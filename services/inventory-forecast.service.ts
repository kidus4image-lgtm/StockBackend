import prisma from '../config/database';

export interface StockForecast {
  productId: number;
  productName: string;
  sku: string;
  currentAvailable: number;
  dailyConsumption: number;
  daysUntilStockout: number | null;
  reorderDate: string | null;
  status: 'Critical' | 'Warning' | 'Healthy';
  minStock: number;
  velocity: 'Fast' | 'Medium' | 'Slow' | 'Stagnant';
}

export async function getInventoryForecast(lookbackDays: number = 30): Promise<StockForecast[]> {
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - lookbackDays * 24 * 60 * 60 * 1000);

  const products = await prisma.product.findMany({
    where: { isDeleted: false },
    include: {
      batches: true
    },
    orderBy: { name: 'asc' }
  });

  const consumption = await prisma.$queryRaw<any[]>`
    SELECT
      p.id as "productId",
      COUNT(DISTINCT DATE(o."createdAt")) as days_with_sales,
      SUM(oia.quantity) as total_qty_sold,
      AVG(CAST(oia.quantity as FLOAT)) as avg_qty_per_order
    FROM "Product" p
    LEFT JOIN "OrderItem" oi ON p.id = oi."productId"
    LEFT JOIN "OrderItemAllocation" oia ON oi.id = oia."orderItemId"
    LEFT JOIN "Order" o ON oi."orderId" = o.id
    WHERE p."isDeleted" = false
      AND o.status IN ('Completed', 'Store_Confirmed')
      AND o."createdAt" >= ${startDate}
      AND o."createdAt" <= ${endDate}
    GROUP BY p.id
  `;

  const consumptionMap = new Map(consumption.map(c => [c.productId, c]));

  const forecasts = products.map(product => {
    const totalAvailable = product.batches.reduce((sum, b) => sum + (b.quantity - b.reservedQuantity), 0);
    const consumptionData = consumptionMap.get(product.id);

    let dailyConsumption = 0;
    let velocity: 'Fast' | 'Medium' | 'Slow' | 'Stagnant' = 'Stagnant';

    if (consumptionData?.total_qty_sold) {
      dailyConsumption = consumptionData.total_qty_sold / lookbackDays;

      if (dailyConsumption > 10) velocity = 'Fast';
      else if (dailyConsumption > 3) velocity = 'Medium';
      else if (dailyConsumption > 0.5) velocity = 'Slow';
    }

    let daysUntilStockout: number | null = null;
    let reorderDate: string | null = null;
    let status: 'Critical' | 'Warning' | 'Healthy' = 'Healthy';

    if (dailyConsumption > 0) {
      daysUntilStockout = Math.ceil(totalAvailable / dailyConsumption);
      const leadTimeDays = 7;

      if (daysUntilStockout <= leadTimeDays) {
        status = 'Critical';
      } else if (daysUntilStockout <= leadTimeDays * 2) {
        status = 'Warning';
      }

      if (daysUntilStockout <= product.minStock / (dailyConsumption || 1)) {
        reorderDate = new Date(endDate.getTime() + Math.max(0, (daysUntilStockout - leadTimeDays) * 24 * 60 * 60 * 1000))
          .toISOString()
          .split('T')[0];
      }
    } else if (totalAvailable <= product.minStock) {
      status = totalAvailable === 0 ? 'Critical' : 'Warning';
    }

    return {
      productId: product.id,
      productName: product.name,
      sku: product.sku,
      currentAvailable: totalAvailable,
      dailyConsumption: Math.round(dailyConsumption * 100) / 100,
      daysUntilStockout,
      reorderDate,
      status,
      minStock: product.minStock,
      velocity
    };
  });

  return forecasts.filter(f => f.status !== 'Healthy' || f.velocity !== 'Stagnant');
}

export async function getFastMovingItems(limit: number = 20): Promise<any[]> {
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - 30 * 24 * 60 * 60 * 1000);

  return await prisma.$queryRaw<any[]>`
    SELECT
      p.id,
      p.name,
      p.sku,
      SUM(oia.quantity) as total_qty_30d,
      COUNT(DISTINCT oi."orderId") as order_count,
      AVG(CAST(oia.quantity as FLOAT)) as avg_per_order
    FROM "Product" p
    INNER JOIN "OrderItem" oi ON p.id = oi."productId"
    INNER JOIN "OrderItemAllocation" oia ON oi.id = oia."orderItemId"
    INNER JOIN "Order" o ON oi."orderId" = o.id
    WHERE p."isDeleted" = false
      AND o.status IN ('Completed', 'Store_Confirmed')
      AND o."createdAt" >= ${startDate}
      AND o."createdAt" <= ${endDate}
    GROUP BY p.id, p.name, p.sku
    ORDER BY total_qty_30d DESC
    LIMIT ${limit}
  `;
}

export async function getSlowMovingItems(limit: number = 20): Promise<any[]> {
  const endDate = new Date();
  const startDate = new Date(endDate.getTime() - 90 * 24 * 60 * 60 * 1000);

  return await prisma.$queryRaw<any[]>`
    SELECT
      p.id,
      p.name,
      p.sku,
      SUM(b.quantity) as total_on_hand,
      COALESCE(SUM(oia.quantity), 0) as total_qty_90d,
      EXTRACT(DAY FROM NOW() - MAX(COALESCE(o."createdAt", b."receivedDate"))) as days_since_last_movement
    FROM "Product" p
    INNER JOIN "Batch" b ON p.id = b."productId"
    LEFT JOIN "OrderItem" oi ON p.id = oi."productId"
    LEFT JOIN "OrderItemAllocation" oia ON oi.id = oia."orderItemId"
    LEFT JOIN "Order" o ON oi."orderId" = o.id AND (o.status IN ('Completed', 'Store_Confirmed') AND o."createdAt" >= ${startDate})
    WHERE p."isDeleted" = false
    GROUP BY p.id, p.name, p.sku
    HAVING COALESCE(SUM(oia.quantity), 0) < 5 AND SUM(b.quantity) > 0
    ORDER BY total_qty_90d ASC, days_since_last_movement DESC
    LIMIT ${limit}
  `;
}
