import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getPurchaseOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const { status, supplierId, page = '1', limit = '20' } = req.query;
    const skip = (parseInt(page as string) - 1) * parseInt(limit as string);
    const take = parseInt(limit as string);

    const where: any = {};
    if (status) where.status = status;
    if (supplierId) where.supplierId = parseInt(supplierId as string);

    const [orders, total] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where,
        include: {
          supplier: true,
          items: { include: { product: true } }
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take
      }),
      prisma.purchaseOrder.count({ where })
    ]);

    res.json({ data: orders, total, page: parseInt(page as string), limit: take });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch purchase orders' });
  }
}

export async function getPurchaseOrderById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const order = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        items: { include: { product: true } },
        receipts: { include: { items: true } }
      }
    });
    if (!order) return res.status(404).json({ error: 'Purchase order not found' });
    res.json(order);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch purchase order' });
  }
}

export async function createPurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const { supplierId, expectedDate, notes, items } = req.body;
    const createdBy = req.user?.username || 'System';

    const poNumber = `PO-${Date.now()}-${Math.floor(Math.random() * 10000)}`;

    const totalAmount = items.reduce((sum: number, item: any) =>
      sum + (parseFloat(item.purchasePrice) * parseInt(item.quantity)), 0
    );

    const order = await prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: parseInt(supplierId),
        expectedDate: expectedDate ? new Date(expectedDate) : null,
        notes,
        totalAmount,
        createdBy,
        items: {
          create: items.map((item: any) => ({
            productId: parseInt(item.productId),
            quantity: parseInt(item.quantity),
            purchasePrice: parseFloat(item.purchasePrice)
          }))
        }
      },
      include: {
        supplier: true,
        items: { include: { product: true } }
      }
    });

    res.status(201).json(order);
  } catch (err: any) {
    console.error('Create PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to create purchase order' });
  }
}

export async function updatePurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { supplierId, expectedDate, notes, items } = req.body;

    const existing = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: true }
    });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });

    if (existing.status !== 'Draft') {
      return res.status(400).json({ error: 'Only Draft purchase orders can be edited' });
    }

    const totalAmount = items.reduce((sum: number, item: any) =>
      sum + (parseFloat(item.purchasePrice) * parseInt(item.quantity)), 0
    );

    const updated = await prisma.$transaction(async (tx) => {
      await tx.purchaseOrderItem.deleteMany({ where: { purchaseOrderId: id } });

      return tx.purchaseOrder.update({
        where: { id },
        data: {
          supplierId: parseInt(supplierId),
          expectedDate: expectedDate ? new Date(expectedDate) : null,
          notes,
          totalAmount,
          items: {
            create: items.map((item: any) => ({
              productId: parseInt(item.productId),
              quantity: parseInt(item.quantity),
              purchasePrice: parseFloat(item.purchasePrice)
            }))
          }
        },
        include: {
          supplier: true,
          items: { include: { product: true } }
        }
      });
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Update PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to update purchase order' });
  }
}

// Draft → Submitted (creator or anyone with manage permission)
export async function submitPurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const username = req.user?.username || req.body.username || 'System';

    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });
    if (existing.status !== 'Draft') {
      return res.status(400).json({ error: 'Only Draft purchase orders can be submitted for approval' });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'Submitted', submittedBy: username, submittedAt: new Date() },
      include: { supplier: true, items: { include: { product: true } } }
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Submit PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to submit purchase order' });
  }
}

// Submitted → Manager_Approved (manager/admin only)
export async function approvePurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const username = req.user?.username || req.body.username || 'System';

    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });
    if (existing.status !== 'Submitted') {
      return res.status(400).json({ error: 'Purchase order must be Submitted before manager approval' });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'Manager_Approved', approvedBy: username, approvedAt: new Date() },
      include: { supplier: true, items: { include: { product: true } } }
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Approve PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to approve purchase order' });
  }
}

// Submitted or Manager_Approved → Rejected (manager/admin only)
export async function rejectPurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { reason } = req.body;
    const username = req.user?.username || req.body.username || 'System';

    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });
    if (!['Submitted', 'Manager_Approved'].includes(existing.status)) {
      return res.status(400).json({ error: 'Only Submitted or Manager-Approved orders can be rejected' });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: 'Rejected',
        rejectedBy: username,
        rejectedAt: new Date(),
        rejectionReason: reason || 'No reason provided'
      },
      include: { supplier: true, items: { include: { product: true } } }
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Reject PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to reject purchase order' });
  }
}

// Manager_Approved → Sent (finance/manager — actually dispatched to supplier)
export async function sendPurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const username = req.user?.username || req.body.username || 'System';

    const existing = await prisma.purchaseOrder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });
    if (existing.status !== 'Manager_Approved') {
      return res.status(400).json({ error: 'Purchase order must be Manager Approved before sending to supplier' });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: { status: 'Sent', sentBy: username, sentAt: new Date() },
      include: { supplier: true, items: { include: { product: true } } }
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Send PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to send purchase order' });
  }
}

export async function cancelPurchaseOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { reason } = req.body;

    const existing = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: { items: true }
    });
    if (!existing) return res.status(404).json({ error: 'Purchase order not found' });
    if (['Received', 'Cancelled', 'Rejected'].includes(existing.status)) {
      return res.status(400).json({ error: `Cannot cancel a ${existing.status} purchase order` });
    }

    const updated = await prisma.purchaseOrder.update({
      where: { id },
      data: {
        status: 'Cancelled',
        notes: existing.notes
          ? `${existing.notes}\n\nCancelled: ${reason || 'No reason provided'}`
          : `Cancelled: ${reason || 'No reason provided'}`
      },
      include: { supplier: true, items: { include: { product: true } } }
    });

    res.json(updated);
  } catch (err: any) {
    console.error('Cancel PO error:', err);
    res.status(500).json({ error: err.message || 'Failed to cancel purchase order' });
  }
}
