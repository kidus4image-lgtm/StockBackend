import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function exportInvoices(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const employeeId = req.query.employeeId as string | undefined;
    const salesType = req.query.salesType as string | undefined;
    const where: any = {};
    if (startDate) where.invoiceDate = { ...where.invoiceDate, gte: new Date(startDate) };
    if (endDate) where.invoiceDate = { ...where.invoiceDate, lte: new Date(endDate) };
    if (employeeId) where.salesRepId = parseInt(employeeId);
    if (salesType) where.salesType = salesType;

    const invoices = await prisma.invoice.findMany({
      where,
      include: { customer: true, salesRep: true, payments: true },
      orderBy: { invoiceDate: 'desc' }
    });

    const csvData = [
      ['Invoice #', 'Customer', 'Invoice Date', 'Due Date', 'Amount', 'Paid', 'Remaining', 'Status', 'Sales Type', 'Sales Rep', 'FS Number'].join(','),
      ...invoices.map(inv => [
        inv.invoiceNumber || '', inv.customer.customerName,
        inv.invoiceDate?.toISOString().split('T')[0] || '',
        inv.paymentDate?.toISOString().split('T')[0] || '',
        inv.amount || 0, inv.totalPayed || 0, inv.remainingPayment || 0,
        inv.status, inv.salesType || '',
        inv.salesRep ? `${inv.salesRep.firstName} ${inv.salesRep.middleName} ${inv.salesRep.lastName}`.trim() : '',
        inv.fsNumber || ''
      ].map(v => `"${v}"`).join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=invoices-export-${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csvData);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export invoices' });
  }
}

export async function exportOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const status = req.query.status as string | undefined;
    const salesType = req.query.salesType as string | undefined;
    const where: any = {};
    if (status) where.status = status;
    if (salesType) where.salesType = salesType;

    const orders = await prisma.order.findMany({
      where,
      include: { customer: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' }
    });

    const csvData = [
      ['Order #', 'Customer', 'Status', 'Sales Type', 'Total Amount', 'Created By', 'Created At', 'Manager Approved', 'Finance Approved', 'Store Confirmed'].join(','),
      ...orders.map(o => [
        o.orderNumber || '', o.customer?.customerName || 'N/A',
        o.status, o.salesType || '',
        o.totalAmount || 0, o.createdBy || '',
        o.createdAt?.toISOString().split('T')[0] || '',
        o.managerApprovedAt ? 'Yes' : 'No',
        o.financeApprovedBy ? 'Yes' : 'No',
        o.storeConfirmedBy ? 'Yes' : 'No'
      ].map(v => `"${v}"`).join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=orders-export-${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csvData);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export orders' });
  }
}

export async function exportPurchaseOrders(req: AuthenticatedRequest, res: Response) {
  try {
    const status = req.query.status as string | undefined;
    const where: any = {};
    if (status) where.status = status;

    const purchaseOrders = await prisma.purchaseOrder.findMany({
      where,
      include: { supplier: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' }
    });

    const csvData = [
      ['PO #', 'Supplier', 'Status', 'Order Date', 'Expected Date', 'Total Amount', 'Created By', 'Items'].join(','),
      ...purchaseOrders.map(po => [
        po.poNumber || '', po.supplier?.name || 'N/A',
        po.status,
        po.orderDate?.toISOString().split('T')[0] || '',
        po.expectedDate?.toISOString().split('T')[0] || '',
        po.totalAmount || 0,
        po.createdBy || '',
        po.items?.length || 0
      ].map(v => `"${v}"`).join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=purchase-orders-export-${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csvData);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export purchase orders' });
  }
}

export async function exportStockOnHand(req: AuthenticatedRequest, res: Response) {
  try {
    const batches = await prisma.batch.findMany({
      where: { quantity: { gt: 0 } },
      include: { product: true },
      orderBy: { product: { name: 'asc' } }
    });

    const csvData = [
      ['Product', 'SKU', 'Batch #', 'Quantity', 'Initial Qty', 'Purchase Price', 'Total Value', 'Expiry Date', 'Received Date'].join(','),
      ...batches.map(b => [
        b.product?.name || 'N/A',
        b.product?.sku || '',
        b.batchNumber || '',
        b.quantity || 0,
        b.initialQuantity || 0,
        b.purchasePrice || 0,
        ((b.quantity || 0) * (b.purchasePrice || 0)).toFixed(2),
        b.expiryDate?.toISOString().split('T')[0] || '',
        b.receivedDate?.toISOString().split('T')[0] || ''
      ].map(v => `"${v}"`).join(','))
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename=stock-on-hand-export-${new Date().toISOString().split('T')[0]}.csv`);
    res.send(csvData);
  } catch (err) {
    res.status(500).json({ error: 'Failed to export stock on hand' });
  }
}
