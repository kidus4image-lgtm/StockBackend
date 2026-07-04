import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';
import { notifyLowStock } from '../services/notification.service';
import { logInventoryAdjustment } from '../services/inventory-adjustment.service';
import { parseFlexiblePosDate } from '../utils/pos-date';

export async function getPurchaseReceipts(req: AuthenticatedRequest, res: Response) {
  try {
    const { purchaseOrderId, supplierId, purchaseType, page = '1', limit = '20' } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
    const take = parseInt(limit as string);

    const where: any = {};
    if (purchaseOrderId) where.purchaseOrderId = parseInt(purchaseOrderId as string);
    if (supplierId) where.supplierId = parseInt(supplierId as string);
    if (purchaseType) where.purchaseType = purchaseType;

    const [receipts, total] = await Promise.all([
      prisma.purchaseReceipt.findMany({
        where,
        include: {
          supplier: true,
          purchaseOrder: { select: { id: true, poNumber: true } },
          items: { include: { product: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take
      }),
      prisma.purchaseReceipt.count({ where })
    ]);

    res.json({ data: receipts, total, page: parseInt(page as string), limit: take });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch purchases' });
  }
}

export async function getPurchaseReceiptById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const receipt = await prisma.purchaseReceipt.findUnique({
      where: { id },
      include: {
        supplier: true,
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: { include: { product: true, purchaseOrderItem: true } }
      }
    });
    if (!receipt) return res.status(404).json({ error: 'Purchase not found' });

    const itemsWithBatch = await Promise.all((receipt.items as any[]).map(async (item: any) => {
      const batch = await prisma.batch.findFirst({
        where: { productId: item.productId, batchNumber: item.batchNumber },
        select: { id: true, quantity: true, initialQuantity: true }
      });
      return { ...item, batch: batch || null };
    }));

    res.json({ ...receipt, items: itemsWithBatch });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch purchase' });
  }
}

export async function createPurchaseReceipt(req: AuthenticatedRequest, res: Response) {
  try {
    const {
      purchaseOrderId,
      purchaseType = purchaseOrderId ? 'PO_Backed' : 'Direct',
      supplierId,
      supplierInvoiceNo,
      receivedDate,
      receivedBy,
      notes,
      items
    } = req.body;

    const username = receivedBy || req.user?.username || 'System';
    const isDirect = !purchaseOrderId || purchaseType === 'Direct';

    // ── PO-backed validation ────────────────────────────────────────
    let po: any = null;
    if (!isDirect) {
      po = await prisma.purchaseOrder.findUnique({
        where: { id: parseInt(purchaseOrderId) },
        include: { items: true }
      });
      if (!po) return res.status(404).json({ error: 'Purchase order not found' });

      const validStatuses = ['Sent', 'Partial_Received'];
      if (!validStatuses.includes(po.status)) {
        return res.status(400).json({
          error: `Purchase order must be Sent or Partial_Received to receive against. Current: ${po.status}`
        });
      }
      if (po.supplierId !== parseInt(supplierId)) {
        return res.status(400).json({ error: 'Supplier does not match purchase order' });
      }
      for (const item of items) {
        const poItem = po.items.find((i: any) => i.id === parseInt(item.purchaseOrderItemId));
        if (!poItem) {
          return res.status(400).json({ error: `PO item ${item.purchaseOrderItemId} not found in this order` });
        }
        const remaining = poItem.quantity - poItem.receivedQuantity;
        if (parseInt(item.quantity) > remaining) {
          return res.status(400).json({
            error: `Quantity exceeds remaining for PO item ${poItem.id}. Remaining: ${remaining}, Requested: ${item.quantity}`
          });
        }
        if (poItem.productId !== parseInt(item.productId)) {
          return res.status(400).json({ error: `Product mismatch for PO item ${poItem.id}` });
        }
      }
    }

    // ── Direct-purchase validation ──────────────────────────────────
    if (isDirect) {
      if (!supplierId) return res.status(400).json({ error: 'Supplier is required for direct purchases' });
      if (!supplierInvoiceNo || !supplierInvoiceNo.trim()) {
        return res.status(400).json({ error: 'Supplier invoice number is required for direct purchases' });
      }
      if (!items || items.length === 0) {
        return res.status(400).json({ error: 'At least one item is required' });
      }
    }

    // ── Pre-validate item fields before opening transaction ─────────
    const batchNumbersSeen = new Set<string>();
    for (const item of items) {
      const quantity = parseInt(item.quantity);
      if (!Number.isFinite(quantity) || quantity <= 0) {
        return res.status(400).json({
          error: `Invalid quantity "${item.quantity}" for item. All quantities must be positive numbers.`
        });
      }
      if (!item.batchNumber || !item.batchNumber.trim()) {
        return res.status(400).json({ error: 'Batch number is required for every item.' });
      }
      const bn = item.batchNumber.trim();
      if (batchNumbersSeen.has(bn)) {
        return res.status(400).json({ error: `Duplicate batch number "${bn}". Each item must have a unique batch number.` });
      }
      batchNumbersSeen.add(bn);
    }

    const receiptNumber = `PUR-${Date.now()}-${Math.floor(Math.random() * 1000000)}`;

    const result = await prisma.$transaction(async (tx) => {
      const receipt = await tx.purchaseReceipt.create({
        data: {
          receiptNumber,
          purchaseType: isDirect ? 'Direct' : 'PO_Backed',
          purchaseOrderId: isDirect ? null : parseInt(purchaseOrderId),
          supplierId: parseInt(supplierId),
          supplierInvoiceNo: supplierInvoiceNo?.trim() || null,
          receivedDate: parseFlexiblePosDate(receivedDate) || new Date(),
          receivedBy: username,
          notes
        }
      });

      for (const item of items) {
        const productId = parseInt(item.productId);
        const quantity = parseInt(item.quantity);
        const purchasePrice = parseFloat(item.purchasePrice);
        const batchNumber = item.batchNumber.trim();
        const expiryDate = parseFlexiblePosDate(item.expiryDate) || null;

        await tx.purchaseReceiptItem.create({
          data: {
            purchaseReceiptId: receipt.id,
            purchaseOrderItemId: isDirect ? null : parseInt(item.purchaseOrderItemId),
            productId,
            batchNumber,
            quantity,
            purchasePrice,
            expiryDate
          }
        });

        const batch = await tx.batch.create({
          data: {
            productId,
            batchNumber,
            quantity,
            initialQuantity: quantity,
            purchasePrice,
            expiryDate,
            receivedDate: parseFlexiblePosDate(receivedDate) || new Date()
          }
        });

        await logInventoryAdjustment(tx, {
          productId,
          batchId: batch.id,
          quantityChanged: quantity,
          reason: `${isDirect ? 'Direct purchase' : 'PO receipt'} ${receipt.receiptNumber}: ${batchNumber}`,
          adjustedBy: username,
          adjustmentType: 'Addition',
        });

        // For PO-backed: update PO item received quantity
        if (!isDirect) {
          await tx.purchaseOrderItem.update({
            where: { id: parseInt(item.purchaseOrderItemId) },
            data: { receivedQuantity: { increment: quantity } }
          });
        }

        notifyLowStock(productId).catch(err => console.error('Low stock check failed:', err));
      }

      // For PO-backed: auto-update PO status
      if (!isDirect && po) {
        const updatedItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: parseInt(purchaseOrderId) }
        });
        const allReceived = updatedItems.every((i: any) => i.receivedQuantity >= i.quantity);
        const anyReceived = updatedItems.some((i: any) => i.receivedQuantity > 0);
        const newStatus = allReceived ? 'Received' : anyReceived ? 'Partial_Received' : po.status;
        await tx.purchaseOrder.update({
          where: { id: parseInt(purchaseOrderId) },
          data: { status: newStatus }
        });
      }

      return receipt;
    });

    const fullReceipt = await prisma.purchaseReceipt.findUnique({
      where: { id: result.id },
      include: {
        supplier: true,
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: { include: { product: true, purchaseOrderItem: true } }
      }
    });

    res.status(201).json(fullReceipt);
  } catch (err: any) {
    console.error('Create purchase error:', err);
    res.status(500).json({ error: err.message || 'Failed to create purchase' });
  }
}

export async function voidPurchaseReceipt(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id);
    const { voidReason, username } = req.body;
    const voidedBy = username || req.user?.username || 'System';

    const receipt = await prisma.purchaseReceipt.findUnique({
      where: { id },
      include: {
        items: { include: { product: true } },
        purchaseOrder: true
      }
    });
    if (!receipt) return res.status(404).json({ error: 'Purchase not found' });
    if (receipt.isVoided) return res.status(400).json({ error: 'Purchase is already voided' });

    // For each item, find the batch created by this purchase and check consumption
    const batchData = await Promise.all(receipt.items.map(async (item: any) => {
      const batch = await prisma.batch.findFirst({
        where: { productId: item.productId, batchNumber: item.batchNumber }
      });
      return { item, batch };
    }));

    const consumed = batchData.filter(({ item, batch }: any) =>
      batch && batch.quantity < batch.initialQuantity
    );
    if (consumed.length > 0) {
      const names = consumed.map((c: any) => `${c.item.product.name} (batch ${c.item.batchNumber})`).join(', ');
      return res.status(400).json({
        error: `Cannot void: inventory from this purchase has already been sold or consumed — ${names}. Raise a manual adjustment instead.`
      });
    }

    const reserved = batchData.filter(({ batch }: any) => batch && batch.reservedQuantity > 0);
    if (reserved.length > 0) {
      const names = reserved.map((c: any) =>
        `${c.item.product.name} (batch ${c.item.batchNumber}, ${c.batch.reservedQuantity} units reserved)`
      ).join(', ');
      return res.status(400).json({
        error: `Cannot void: stock from this purchase is reserved for pending orders — ${names}. Cancel those orders first.`
      });
    }

    await prisma.$transaction(async (tx: any) => {
      // Reverse inventory for each item
      for (const { item, batch } of batchData) {
        if (!batch || batch.quantity === 0) continue;

        await logInventoryAdjustment(tx, {
          productId: item.productId,
          batchId: batch.id,
          quantityChanged: batch.quantity,
          reason: `Void of purchase ${receipt.receiptNumber}: batch ${item.batchNumber}`,
          adjustedBy: voidedBy,
          adjustmentType: 'Reduction'
        });

        await tx.batch.update({
          where: { id: batch.id },
          data: { quantity: 0, initialQuantity: 0 }
        });
      }

      // Reverse PO received quantities if PO-backed
      if (receipt.purchaseOrderId) {
        for (const item of receipt.items as any[]) {
          if (item.purchaseOrderItemId) {
            await tx.purchaseOrderItem.update({
              where: { id: item.purchaseOrderItemId },
              data: { receivedQuantity: { decrement: item.quantity } }
            });
          }
        }
        // Recalculate PO status
        const poItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: receipt.purchaseOrderId }
        });
        const anyReceived = poItems.some((i: any) => i.receivedQuantity > 0);
        await tx.purchaseOrder.update({
          where: { id: receipt.purchaseOrderId },
          data: { status: anyReceived ? 'Partial_Received' : 'Sent' }
        });
      }

      await tx.purchaseReceipt.update({
        where: { id },
        data: { isVoided: true, voidedBy, voidedAt: new Date(), voidReason: voidReason || null }
      });
    });

    res.json({ message: 'Purchase voided and inventory reversed successfully' });
  } catch (err: any) {
    console.error('Void purchase error:', err);
    res.status(500).json({ error: err.message || 'Failed to void purchase' });
  }
}

export async function updatePurchaseReceipt(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id);
    const { receivedDate, notes, supplierInvoiceNo, items, username } = req.body;
    const updatedBy = username || req.user?.username || 'System';

    const receipt = await prisma.purchaseReceipt.findUnique({
      where: { id },
      include: { items: { include: { product: true } } }
    });
    if (!receipt) return res.status(404).json({ error: 'Purchase not found' });
    if (receipt.isVoided) return res.status(400).json({ error: 'Cannot edit a voided purchase' });

    const isDirect = receipt.purchaseType === 'Direct';

    // Pre-validate: block quantity changes if any batch has been consumed
    if (isDirect && Array.isArray(items)) {
      const hasQtyChange = items.some((newItem: any) => {
        const oldItem = (receipt.items as any[]).find((i: any) => i.id === parseInt(newItem.id));
        return oldItem && parseInt(newItem.quantity) !== oldItem.quantity;
      });
      if (hasQtyChange) {
        const batchChecks = await Promise.all((receipt.items as any[]).map(async (item: any) => {
          const batch = await prisma.batch.findFirst({ where: { productId: item.productId, batchNumber: item.batchNumber } });
          return { item, batch };
        }));
        const consumed = batchChecks.filter(({ batch }: any) => batch && batch.quantity < batch.initialQuantity);
        if (consumed.length > 0) {
          const names = consumed.map((c: any) => `${c.item.product.name} (batch ${c.item.batchNumber})`).join(', ');
          return res.status(400).json({
            error: `Cannot change quantities: inventory has already been sold — ${names}. Void and re-create if a correction is needed.`
          });
        }
      }
    }

    await prisma.$transaction(async (tx: any) => {
      await tx.purchaseReceipt.update({
        where: { id },
        data: {
          receivedDate: receivedDate ? parseFlexiblePosDate(receivedDate) || new Date() : undefined,
          notes: notes !== undefined ? notes : undefined,
          supplierInvoiceNo: isDirect && supplierInvoiceNo !== undefined ? supplierInvoiceNo : undefined,
        }
      });

      if (isDirect && Array.isArray(items)) {
        for (const newItem of items) {
          const oldItem = (receipt.items as any[]).find((i: any) => i.id === parseInt(newItem.id));
          if (!oldItem) continue;
          const oldQty = oldItem.quantity;
          const newQty = parseInt(newItem.quantity);
          if (isNaN(newQty) || newQty <= 0) throw new Error(`Invalid quantity for ${oldItem.product.name}`);
          const diff = newQty - oldQty;
          if (diff === 0) continue;

          const batch = await tx.batch.findFirst({
            where: { productId: oldItem.productId, batchNumber: oldItem.batchNumber }
          });
          if (!batch) throw new Error(`Batch ${oldItem.batchNumber} for ${oldItem.product.name} not found`);

          await tx.batch.update({ where: { id: batch.id }, data: { quantity: { increment: diff } } });

          await logInventoryAdjustment(tx, {
            productId: oldItem.productId, batchId: batch.id,
            quantityChanged: Math.abs(diff),
            reason: `Edit of purchase ${receipt.receiptNumber}: qty ${oldQty} → ${newQty} (batch ${oldItem.batchNumber})`,
            adjustedBy: updatedBy,
            adjustmentType: diff > 0 ? 'Addition' : 'Reduction'
          });

          await tx.purchaseReceiptItem.update({ where: { id: oldItem.id }, data: { quantity: newQty } });
        }
      }
    });

    const updated = await prisma.purchaseReceipt.findUnique({
      where: { id },
      include: {
        supplier: true,
        purchaseOrder: { select: { id: true, poNumber: true } },
        items: { include: { product: true, purchaseOrderItem: true } }
      }
    });
    res.json(updated);
  } catch (err: any) {
    console.error('Update purchase error:', err);
    res.status(500).json({ error: err.message || 'Failed to update purchase' });
  }
}

export async function reactivatePurchaseReceipt(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id);
    const { username } = req.body;
    const reactivatedBy = username || req.user?.username || 'System';

    const receipt = await prisma.purchaseReceipt.findUnique({
      where: { id },
      include: { items: { include: { product: true } } }
    });
    if (!receipt) return res.status(404).json({ error: 'Purchase not found' });
    if (!receipt.isVoided) return res.status(400).json({ error: 'Purchase is not voided' });

    await prisma.$transaction(async (tx: any) => {
      // Atomically claim the void — prevents concurrent double-reactivation
      const claimed = await tx.purchaseReceipt.updateMany({
        where: { id, isVoided: true },
        data: { isVoided: false, voidedBy: null, voidedAt: null, voidReason: null }
      });
      if (claimed.count === 0) {
        throw new Error('Purchase is not voided or was already reactivated');
      }

      for (const item of receipt.items as any[]) {
        const batch = await tx.batch.findFirst({
          where: { productId: item.productId, batchNumber: item.batchNumber }
        });
        if (!batch) throw new Error(`Batch ${item.batchNumber} for ${item.product.name} no longer exists`);

        await tx.batch.update({
          where: { id: batch.id },
          data: { quantity: { increment: item.quantity }, initialQuantity: { increment: item.quantity } }
        });

        await logInventoryAdjustment(tx, {
          productId: item.productId, batchId: batch.id,
          quantityChanged: item.quantity,
          reason: `Reactivation of voided purchase ${receipt.receiptNumber}: batch ${item.batchNumber}`,
          adjustedBy: reactivatedBy, adjustmentType: 'Addition'
        });
      }

      if (receipt.purchaseOrderId) {
        for (const item of receipt.items as any[]) {
          if (item.purchaseOrderItemId) {
            await tx.purchaseOrderItem.update({
              where: { id: item.purchaseOrderItemId },
              data: { receivedQuantity: { increment: item.quantity } }
            });
          }
        }
        const poItems = await tx.purchaseOrderItem.findMany({
          where: { purchaseOrderId: receipt.purchaseOrderId }
        });
        const allReceived = poItems.every((i: any) => i.receivedQuantity >= i.quantity);
        const anyReceived = poItems.some((i: any) => i.receivedQuantity > 0);
        await tx.purchaseOrder.update({
          where: { id: receipt.purchaseOrderId },
          data: { status: allReceived ? 'Received' : anyReceived ? 'Partial_Received' : 'Sent' }
        });
      }
    });

    res.json({ message: 'Purchase reactivated — inventory restored successfully' });
  } catch (err: any) {
    console.error('Reactivate purchase error:', err);
    res.status(500).json({ error: err.message || 'Failed to reactivate purchase' });
  }
}
