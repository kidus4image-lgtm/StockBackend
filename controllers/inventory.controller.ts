import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';
import { notifyLowStock } from '../services/notification.service';

export async function getProducts(req: AuthenticatedRequest, res: Response) {
  try {
    const products = await prisma.product.findMany({
      where: { isDeleted: false },
      include: {
        batches: {
          orderBy: { receivedDate: 'desc' }
        }
      },
      orderBy: { name: 'asc' }
    });
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch products' });
  }
}

export async function createProduct(req: AuthenticatedRequest, res: Response) {
  try {
    const { name, sku, description, price, minStock, purchaseUnit, sellingUnit, conversionFactor, showOnPriceList } = req.body;
    const product = await prisma.product.create({
      data: { name, sku, description, price, minStock, purchaseUnit, sellingUnit, conversionFactor, showOnPriceList }
    });
    res.status(201).json(product);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Product name or SKU already exists' });
    }
    res.status(500).json({ error: 'Failed to create product' });
  }
}

export async function getProductById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const product = await prisma.product.findUnique({
      where: { id },
      include: {
        batches: { orderBy: { receivedDate: 'desc' } },
        adjustments: { include: { batch: true }, orderBy: { createdAt: 'desc' } }
      }
    });
    if (!product) return res.status(404).json({ error: 'Product not found' });
    res.json(product);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch product' });
  }
}

export async function updateProduct(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { name, sku, description, price, minStock, purchaseUnit, sellingUnit, conversionFactor, showOnPriceList } = req.body;
    const product = await prisma.product.update({
      where: { id },
      data: { name, sku, description, price, minStock, purchaseUnit, sellingUnit, conversionFactor, showOnPriceList }
    });
    res.json(product);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update product' });
  }
}

export async function deleteProduct(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    await prisma.product.update({
      where: { id },
      data: { isDeleted: true }
    });
    res.json({ message: 'Product deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete product' });
  }
}

export async function getBatches(req: AuthenticatedRequest, res: Response) {
  try {
    const batches = await prisma.batch.findMany({
      include: { product: true },
      orderBy: { receivedDate: 'desc' }
    });
    res.json(batches);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch batches' });
  }
}

export async function createBatch(req: AuthenticatedRequest, res: Response) {
  try {
    const { productId, batchNumber, quantity, purchasePrice, expiryDate } = req.body;
    const batch = await prisma.batch.create({
      data: {
        productId,
        batchNumber,
        quantity,
        initialQuantity: quantity,
        purchasePrice,
        expiryDate: expiryDate ? new Date(expiryDate) : null
      }
    });
    notifyLowStock(productId).catch(err => console.error('Failed to check low stock:', err));
    res.status(201).json(batch);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create batch' });
  }
}

export async function getAdjustments(req: AuthenticatedRequest, res: Response) {
  try {
    const adjustments = await prisma.inventoryAdjustment.findMany({
      include: { product: true, batch: true },
      orderBy: { createdAt: 'desc' }
    });
    res.json(adjustments);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch adjustments' });
  }
}

export async function getReservedReport(req: AuthenticatedRequest, res: Response) {
  try {
    const allocations = await prisma.orderItemAllocation.findMany({
      include: {
        orderItem: {
          include: {
            product: { select: { id: true, name: true, sku: true } },
            order: {
              include: {
                customer: {
                  select: { id: true, customerName: true, salesRep: { select: { id: true, firstName: true, lastName: true } } }
                }
              }
            }
          }
        },
        batch: { select: { id: true, batchNumber: true } }
      },
      orderBy: { id: 'desc' }
    });

    const report = allocations.map(a => ({
      id: a.id,
      productId: a.orderItem.product.id,
      productName: a.orderItem.product.name,
      productSku: a.orderItem.product.sku,
      batchId: a.batch.id,
      batchNumber: a.batch.batchNumber,
      reservedQuantity: a.quantity,
      orderId: a.orderItem.orderId,
      orderNumber: a.orderItem.order.orderNumber,
      orderStatus: a.orderItem.order.status,
      customerId: a.orderItem.order.customer.id,
      customerName: a.orderItem.order.customer.customerName,
      salesRepName: a.orderItem.order.customer.salesRep
        ? `${a.orderItem.order.customer.salesRep.firstName} ${a.orderItem.order.customer.salesRep.lastName}`
        : null,
      createdAt: a.orderItem.order.createdAt,
    }));

    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reserved stock report' });
  }
}

export async function updateProductPrice(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { price, reason } = req.body;
    const changedBy = req.user?.username || 'unknown';

    if (price === undefined || price === null) {
      return res.status(400).json({ error: 'price is required' });
    }
    const newPrice = parseFloat(price);
    if (isNaN(newPrice) || newPrice < 0) {
      return res.status(400).json({ error: 'price must be a non-negative number' });
    }

    const product = await prisma.product.findUnique({ where: { id, isDeleted: false } });
    if (!product) return res.status(404).json({ error: 'Product not found' });

    const updated = await prisma.$transaction(async (tx) => {
      await tx.productPriceHistory.create({
        data: { productId: id, oldPrice: product.price, newPrice, changedBy, reason: reason || null }
      });
      return tx.product.update({ where: { id }, data: { price: newPrice } });
    });

    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update product price' });
  }
}

export async function getProductPriceHistory(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const history = await prisma.productPriceHistory.findMany({
      where: { productId: id },
      orderBy: { createdAt: 'desc' }
    });
    res.json(history);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch price history' });
  }
}

export async function createAdjustment(req: AuthenticatedRequest, res: Response) {
  try {
    const { productId, batchId, adjustmentType, quantityChanged, reason } = req.body;
    const adjustedBy = req.user?.username || 'unknown';

    const adjustment = await prisma.$transaction(async (tx) => {
      if (batchId) {
        const batch = await tx.batch.findUnique({ where: { id: batchId } });
        if (!batch) throw new Error('Batch not found');

        const newQty = adjustmentType === 'Addition'
          ? batch.quantity + quantityChanged
          : batch.quantity - quantityChanged;

        if (newQty < 0) {
          throw new Error(`Cannot reduce by ${quantityChanged}: only ${batch.quantity} in stock`);
        }
        if (adjustmentType === 'Reduction' && newQty < batch.reservedQuantity) {
          throw new Error(
            `Cannot reduce quantity below reserved amount. Reserved: ${batch.reservedQuantity}, reduction would leave: ${newQty}. Cancel the reserving orders first.`
          );
        }

        await tx.batch.update({ where: { id: batchId }, data: { quantity: newQty } });
      }

      return tx.inventoryAdjustment.create({
        data: { productId, batchId, adjustmentType, quantityChanged, reason, adjustedBy }
      });
    });

    if (batchId) {
      notifyLowStock(productId).catch(err => console.error('Failed to check low stock:', err));
    }
    res.status(201).json(adjustment);
  } catch (err: any) {
    if (err.message?.includes('Cannot reduce') || err.message?.includes('Batch not found')) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: 'Failed to create adjustment' });
  }
}
