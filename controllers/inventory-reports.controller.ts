import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getStockOnHand(req: AuthenticatedRequest, res: Response) {
  try {
    const products = await prisma.product.findMany({
      where: { isDeleted: false },
      include: {
        batches: {
          where: { quantity: { gt: 0 } },
          orderBy: { receivedDate: 'desc' }
        }
      },
      orderBy: { name: 'asc' }
    });

    const stockOnHand = products.map(product => {
      const totalQuantity = product.batches.reduce((sum, b) => sum + b.quantity, 0);
      const reservedQuantity = product.batches.reduce((sum, b) => sum + b.reservedQuantity, 0);
      const availableQuantity = totalQuantity - reservedQuantity;
      const totalValue = product.batches.reduce((sum, b) => sum + (b.quantity * b.purchasePrice), 0);
      const avgCost = totalQuantity > 0 ? totalValue / totalQuantity : 0;

      return {
        id: product.id,
        name: product.name,
        sku: product.sku,
        minStock: product.minStock,
        totalQuantity,
        reservedQuantity,
        availableQuantity,
        totalValue,
        avgCost,
        batches: product.batches.map(b => ({
          id: b.id,
          batchNumber: b.batchNumber,
          quantity: b.quantity,
          reservedQuantity: b.reservedQuantity,
          availableQuantity: b.quantity - b.reservedQuantity,
          initialQuantity: b.initialQuantity,
          purchasePrice: b.purchasePrice,
          expiryDate: b.expiryDate,
          receivedDate: b.receivedDate
        }))
      };
    });

    const summary = {
      totalProducts: stockOnHand.length,
      totalUnits: stockOnHand.reduce((s, p) => s + p.totalQuantity, 0),
      totalReserved: stockOnHand.reduce((s, p) => s + p.reservedQuantity, 0),
      totalAvailable: stockOnHand.reduce((s, p) => s + p.availableQuantity, 0),
      totalValue: stockOnHand.reduce((s, p) => s + p.totalValue, 0),
      lowStockCount: stockOnHand.filter(p => p.availableQuantity <= p.minStock && p.minStock > 0).length
    };

    res.json({ stockOnHand, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate stock on hand report' });
  }
}

export async function getInventoryMovement(req: AuthenticatedRequest, res: Response) {
  try {
    const { dateFrom, dateTo, productId } = req.query;
    const movements: any[] = [];

    const batchWhere: any = {};
    if (dateFrom) batchWhere.receivedDate = { ...batchWhere.receivedDate, gte: new Date(dateFrom as string) };
    if (dateTo) batchWhere.receivedDate = { ...batchWhere.receivedDate, lte: new Date(dateTo as string) };
    if (productId) batchWhere.productId = parseInt(productId as string);

    const batches = await prisma.batch.findMany({
      where: batchWhere,
      include: { product: true },
      orderBy: { receivedDate: 'desc' }
    });

    batches.forEach(batch => {
      movements.push({
        date: batch.receivedDate,
        productId: batch.productId,
        productName: batch.product.name,
        sku: batch.product.sku,
        type: 'Stock In',
        quantity: batch.initialQuantity,
        reference: `GRN - ${batch.batchNumber}`,
        batchNumber: batch.batchNumber,
        unitCost: batch.purchasePrice,
        totalCost: batch.initialQuantity * batch.purchasePrice
      });
    });

    const allocWhere: any = {};
    if (productId) allocWhere.orderItem = { productId: parseInt(productId as string) };
    if (dateFrom || dateTo) {
      allocWhere.orderItem = {
        ...allocWhere.orderItem,
        order: {
          createdAt: {
            ...(dateFrom ? { gte: new Date(dateFrom as string) } : {}),
            ...(dateTo ? { lte: new Date(dateTo as string) } : {})
          }
        }
      };
    }

    const allocations = await prisma.orderItemAllocation.findMany({
      where: allocWhere,
      include: {
        batch: { include: { product: true } },
        orderItem: { include: { order: true } }
      }
    });

    allocations.forEach(alloc => {
      movements.push({
        date: alloc.orderItem.order.createdAt,
        productId: alloc.batch.productId,
        productName: alloc.batch.product.name,
        sku: alloc.batch.product.sku,
        type: 'Stock Out',
        quantity: -alloc.quantity,
        reference: alloc.orderItem.order.orderNumber,
        batchNumber: alloc.batch.batchNumber,
        unitCost: alloc.batch.purchasePrice,
        totalCost: alloc.quantity * alloc.batch.purchasePrice
      });
    });

    const adjWhere: any = {};
    if (productId) adjWhere.productId = parseInt(productId as string);
    if (dateFrom) adjWhere.createdAt = { ...adjWhere.createdAt, gte: new Date(dateFrom as string) };
    if (dateTo) adjWhere.createdAt = { ...adjWhere.createdAt, lte: new Date(dateTo as string) };

    const adjustments = await prisma.inventoryAdjustment.findMany({
      where: adjWhere,
      include: { product: true, batch: true }
    });

    adjustments.forEach(adj => {
      movements.push({
        date: adj.createdAt,
        productId: adj.productId,
        productName: adj.product.name,
        sku: adj.product.sku,
        type: `Adjustment (${adj.adjustmentType})`,
        quantity: adj.adjustmentType === 'Addition' ? adj.quantityChanged : -adj.quantityChanged,
        reference: adj.reason,
        batchNumber: adj.batch?.batchNumber || 'N/A',
        unitCost: 0,
        totalCost: 0
      });
    });

    movements.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    let runningBalance = 0;
    const reversed = [...movements].reverse();
    const withBalance = reversed.map(m => {
      runningBalance += m.quantity;
      return { ...m, runningBalance };
    });
    withBalance.reverse();

    const summary = {
      totalMovements: movements.length,
      stockInCount: movements.filter(m => m.type === 'Stock In').length,
      stockOutCount: movements.filter(m => m.type === 'Stock Out').length,
      adjustmentCount: movements.filter(m => m.type.startsWith('Adjustment')).length
    };

    res.json({ movements: withBalance, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate inventory movement report' });
  }
}

export async function getLowStock(req: AuthenticatedRequest, res: Response) {
  try {
    const products = await prisma.product.findMany({
      where: { isDeleted: false, minStock: { gt: 0 } },
      include: {
        batches: true
      },
      orderBy: { name: 'asc' }
    });

    const lowStock = products
      .map(product => {
        const totalQuantity = product.batches.reduce((sum, b) => sum + b.quantity, 0);
        const reservedQuantity = product.batches.reduce((sum, b) => sum + b.reservedQuantity, 0);
        const availableQuantity = totalQuantity - reservedQuantity;
        const deficit = product.minStock - availableQuantity;
        const status = availableQuantity === 0 ? 'Out of Stock' : availableQuantity <= product.minStock ? 'Low Stock' : 'OK';

        return {
          id: product.id,
          name: product.name,
          sku: product.sku,
          minStock: product.minStock,
          totalQuantity,
          reservedQuantity,
          availableQuantity,
          deficit: Math.max(0, deficit),
          status,
          batchCount: product.batches.length
        };
      })
      .filter(p => p.availableQuantity <= p.minStock);

    const summary = {
      totalLowStock: lowStock.length,
      outOfStockCount: lowStock.filter(p => p.status === 'Out of Stock').length,
      lowStockCount: lowStock.filter(p => p.status === 'Low Stock').length,
      totalDeficit: lowStock.reduce((s, p) => s + p.deficit, 0),
      totalReserved: lowStock.reduce((s, p) => s + p.reservedQuantity, 0)
    };

    res.json({ lowStock, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate low stock report' });
  }
}

export async function getOutOfStock(req: AuthenticatedRequest, res: Response) {
  try {
    const products = await prisma.product.findMany({
      where: { isDeleted: false },
      include: {
        batches: true
      },
      orderBy: { name: 'asc' }
    });

    const outOfStock = products
      .map(product => {
        const totalQuantity = product.batches.reduce((sum, b) => sum + b.quantity, 0);
        const reservedQuantity = product.batches.reduce((sum, b) => sum + b.reservedQuantity, 0);
        const availableQuantity = totalQuantity - reservedQuantity;
        const lastBatch = product.batches.slice().sort((a, b) =>
          new Date(b.receivedDate).getTime() - new Date(a.receivedDate).getTime()
        )[0];

        return {
          id: product.id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          totalQuantity,
          reservedQuantity,
          availableQuantity,
          lastReceivedDate: lastBatch?.receivedDate || null,
          lastBatchNumber: lastBatch?.batchNumber || null,
          totalBatchesReceived: product.batches.length
        };
      })
      .filter(p => p.availableQuantity === 0);

    const summary = {
      totalOutOfStock: outOfStock.length,
      totalValueLost: outOfStock.reduce((s, p) => s + p.price, 0)
    };

    res.json({ outOfStock, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate out of stock report' });
  }
}

export async function getReservedStock(req: AuthenticatedRequest, res: Response) {
  try {
    const allocations = await prisma.orderItemAllocation.findMany({
      include: {
        batch: { include: { product: true } },
        orderItem: {
          include: {
            order: { include: { customer: true } }
          }
        }
      },
      orderBy: { id: 'desc' }
    });

    const reservedStock = allocations
      .filter(a => !['Completed', 'Rejected'].includes(a.orderItem.order.status))
      .map(alloc => ({
        id: alloc.id,
        productId: alloc.batch.productId,
        productName: alloc.batch.product.name,
        sku: alloc.batch.product.sku,
        batchNumber: alloc.batch.batchNumber,
        batchTotal: alloc.batch.quantity,
        batchReserved: alloc.batch.reservedQuantity,
        batchAvailable: alloc.batch.quantity - alloc.batch.reservedQuantity,
        allocatedQty: alloc.quantity,
        orderId: alloc.orderItem.orderId,
        orderNumber: alloc.orderItem.order.orderNumber,
        customerName: alloc.orderItem.order.customer.customerName,
        orderStatus: alloc.orderItem.order.status,
        unitCost: alloc.batch.purchasePrice,
        totalReservedValue: alloc.quantity * alloc.batch.purchasePrice
      }));

    const summary = {
      totalReservedItems: reservedStock.length,
      totalReservedQty: reservedStock.reduce((s, r) => s + r.allocatedQty, 0),
      totalReservedValue: reservedStock.reduce((s, r) => s + r.totalReservedValue, 0),
      pendingOrders: [...new Set(reservedStock.map(r => r.orderId))].length
    };

    res.json({ reservedStock, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate reserved stock report' });
  }
}

export async function getGRNReport(req: AuthenticatedRequest, res: Response) {
  try {
    const { dateFrom, dateTo, productId } = req.query;
    const where: any = {};
    if (dateFrom) where.receivedDate = { ...where.receivedDate, gte: new Date(dateFrom as string) };
    if (dateTo) where.receivedDate = { ...where.receivedDate, lte: new Date(dateTo as string) };
    if (productId) where.productId = parseInt(productId as string);

    const batches = await prisma.batch.findMany({
      where,
      include: { product: true },
      orderBy: { receivedDate: 'desc' }
    });

    const grnData = batches.map((batch, index) => ({
      grnNumber: `GRN-${String(index + 1).padStart(4, '0')}`,
      date: batch.receivedDate,
      productId: batch.productId,
      productName: batch.product.name,
      sku: batch.product.sku,
      batchNumber: batch.batchNumber,
      quantityReceived: batch.initialQuantity,
      currentQuantity: batch.quantity,
      purchasePrice: batch.purchasePrice,
      totalCost: batch.initialQuantity * batch.purchasePrice,
      expiryDate: batch.expiryDate
    }));

    const summary = {
      totalGRNs: grnData.length,
      totalQuantityReceived: grnData.reduce((s, g) => s + g.quantityReceived, 0),
      totalCost: grnData.reduce((s, g) => s + g.totalCost, 0),
      uniqueProducts: [...new Set(grnData.map(g => g.productId))].length
    };

    res.json({ grnData, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate GRN report' });
  }
}

export async function getExpiryReport(req: AuthenticatedRequest, res: Response) {
  try {
    const now = new Date();
    const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const batches = await prisma.batch.findMany({
      where: { quantity: { gt: 0 } },
      include: { product: true },
      orderBy: { expiryDate: 'asc' }
    });

    const expired: any[] = [];
    const expiringSoon: any[] = [];
    const valid: any[] = [];
    const noExpiry: any[] = [];

    batches.forEach(batch => {
      const item = {
        id: batch.id,
        batchNumber: batch.batchNumber,
        productId: batch.productId,
        productName: batch.product.name,
        sku: batch.product.sku,
        quantity: batch.quantity,
        initialQuantity: batch.initialQuantity,
        purchasePrice: batch.purchasePrice,
        expiryDate: batch.expiryDate,
        receivedDate: batch.receivedDate,
        daysUntilExpiry: batch.expiryDate
          ? Math.ceil((batch.expiryDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
          : null
      };

      if (!batch.expiryDate) {
        noExpiry.push(item);
      } else if (batch.expiryDate < now) {
        expired.push(item);
      } else if (batch.expiryDate <= thirtyDaysLater) {
        expiringSoon.push(item);
      } else {
        valid.push(item);
      }
    });

    const summary = {
      totalBatches: batches.length,
      expiredCount: expired.length,
      expiringSoonCount: expiringSoon.length,
      validCount: valid.length,
      noExpiryCount: noExpiry.length,
      expiredValue: expired.reduce((s, b) => s + b.quantity * b.purchasePrice, 0),
      expiringSoonValue: expiringSoon.reduce((s, b) => s + b.quantity * b.purchasePrice, 0)
    };

    res.json({ expired, expiringSoon, valid, noExpiry, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate expiry report' });
  }
}

export async function getDailyStockReport(req: AuthenticatedRequest, res: Response) {
  try {
    const { dateFrom, dateTo } = req.query;
    const start = dateFrom ? new Date(dateFrom as string) : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    const end = dateTo ? new Date(dateTo as string) : new Date();

    const dateKey = (d: Date) => d.toISOString().split('T')[0];

    const [batches, adjustments, allocations] = await Promise.all([
      prisma.batch.findMany({
        where: { receivedDate: { gte: start, lte: end } },
        include: { product: true }
      }),
      prisma.inventoryAdjustment.findMany({
        where: { createdAt: { gte: start, lte: end } },
        include: { product: true }
      }),
      prisma.orderItemAllocation.findMany({
        where: {
          orderItem: {
            order: {
              status: { in: ['Store_Confirmed', 'Completed', 'Manager_Approved', 'Finance_Approved'] },
              updatedAt: { gte: start, lte: end }
            }
          }
        },
        include: {
          batch: { include: { product: true } },
          orderItem: { include: { order: true } }
        }
      })
    ]);

    const dailyMap = new Map<string, { date: string; productId: number; productName: string; sku: string; qtyIn: number; qtyOut: number }>();

    for (const b of batches) {
      const key = `${dateKey(b.receivedDate)}-${b.productId}`;
      const existing = dailyMap.get(key) || { date: dateKey(b.receivedDate), productId: b.productId, productName: b.product.name, sku: b.product.sku, qtyIn: 0, qtyOut: 0 };
      existing.qtyIn += b.initialQuantity;
      dailyMap.set(key, existing);
    }

    for (const adj of adjustments) {
      const key = `${dateKey(adj.createdAt)}-${adj.productId}`;
      const existing = dailyMap.get(key) || { date: dateKey(adj.createdAt), productId: adj.productId, productName: adj.product.name, sku: adj.product.sku, qtyIn: 0, qtyOut: 0 };
      if (adj.adjustmentType === 'Addition') {
        existing.qtyIn += adj.quantityChanged;
      } else {
        existing.qtyOut += adj.quantityChanged;
      }
      dailyMap.set(key, existing);
    }

    for (const a of allocations) {
      const key = `${dateKey(a.orderItem.order.updatedAt)}-${a.batch.productId}`;
      const existing = dailyMap.get(key) || { date: dateKey(a.orderItem.order.updatedAt), productId: a.batch.productId, productName: a.batch.product.name, sku: a.batch.product.sku, qtyIn: 0, qtyOut: 0 };
      existing.qtyOut += a.quantity;
      dailyMap.set(key, existing);
    }

    const dailyData = Array.from(dailyMap.values()).sort((a, b) => b.date.localeCompare(a.date) || a.productName.localeCompare(b.productName));

    const summary = {
      totalDays: [...new Set(dailyData.map(d => d.date))].length,
      totalIn: dailyData.reduce((s, d) => s + d.qtyIn, 0),
      totalOut: dailyData.reduce((s, d) => s + d.qtyOut, 0),
      netChange: dailyData.reduce((s, d) => s + d.qtyIn - d.qtyOut, 0),
      distinctProducts: [...new Set(dailyData.map(d => d.productId))].length
    };

    res.json({ dailyData, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate daily stock report' });
  }
}

export async function getInventoryAdjustmentReport(req: AuthenticatedRequest, res: Response) {
  try {
    const { dateFrom, dateTo, productId, adjustmentType } = req.query;
    const where: any = {};
    if (dateFrom) where.createdAt = { ...where.createdAt, gte: new Date(dateFrom as string) };
    if (dateTo) where.createdAt = { ...where.createdAt, lte: new Date(dateTo as string) };
    if (productId) where.productId = parseInt(productId as string);
    if (adjustmentType) where.adjustmentType = adjustmentType;

    const adjustments = await prisma.inventoryAdjustment.findMany({
      where,
      include: { product: true, batch: true },
      orderBy: { createdAt: 'desc' }
    });

    const adjustmentData = adjustments.map(adj => ({
      id: adj.id,
      date: adj.createdAt,
      productId: adj.productId,
      productName: adj.product.name,
      sku: adj.product.sku,
      batchNumber: adj.batch?.batchNumber || 'N/A',
      adjustmentType: adj.adjustmentType,
      quantityChanged: adj.quantityChanged,
      reason: adj.reason,
      adjustedBy: adj.adjustedBy
    }));

    const summary = {
      totalAdjustments: adjustmentData.length,
      additionsCount: adjustmentData.filter(a => a.adjustmentType === 'Addition').length,
      reductionsCount: adjustmentData.filter(a => a.adjustmentType === 'Reduction').length,
      totalQuantityAdded: adjustmentData.filter(a => a.adjustmentType === 'Addition').reduce((s, a) => s + a.quantityChanged, 0),
      totalQuantityReduced: adjustmentData.filter(a => a.adjustmentType === 'Reduction').reduce((s, a) => s + a.quantityChanged, 0)
    };

    res.json({ adjustmentData, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate inventory adjustment report' });
  }
}
