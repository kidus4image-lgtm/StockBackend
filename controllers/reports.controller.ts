import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getInvoiceReport(req: AuthenticatedRequest, res: Response) {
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

    const totalAmount = invoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);
    const totalPaid = invoices.reduce((sum, inv) => sum + (inv.totalPayed || 0), 0);
    const totalOutstanding = invoices.reduce((sum, inv) => sum + (inv.remainingPayment || 0), 0);
    const invoiceCount = invoices.length;

    res.json({ invoices, summary: { totalAmount, totalPaid, totalOutstanding, invoiceCount } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate invoice report' });
  }
}

export async function getPaymentReport(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const paymentMethod = req.query.paymentMethod as string | undefined;
    const where: any = {};
    if (startDate) where.receivedDate = { ...where.receivedDate, gte: new Date(startDate) };
    if (endDate) where.receivedDate = { ...where.receivedDate, lte: new Date(endDate) };
    if (paymentMethod) where.paymentMethod = paymentMethod;

    const payments = await prisma.payment.findMany({
      where,
      include: { invoice: { include: { customer: true, salesRep: true } } },
      orderBy: { receivedDate: 'desc' }
    });

    const totalCollected = payments.filter(p => p.status === 'Collected').reduce((s, p) => s + (p.amount || 0), 0);
    const totalUncollected = payments.filter(p => p.status === 'Uncollected').reduce((s, p) => s + (p.amount || 0), 0);
    const totalBounced = payments.filter(p => p.status === 'Bounced').reduce((s, p) => s + (p.amount || 0), 0);

    res.json({ payments, summary: { totalCollected, totalUncollected, totalBounced, paymentCount: payments.length } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate payment report' });
  }
}

export async function getCustomerReport(req: AuthenticatedRequest, res: Response) {
  try {
    const customers = await prisma.customer.findMany({
      orderBy: { balance: 'desc' },
      include: { invoices: { where: { status: { not: 'Void' } }, include: { payments: true } } }
    });

    const report = customers.map(cust => {
      const totalInvoiced = cust.invoices.reduce((s, inv) => s + (inv.amount || 0), 0);
      const totalPaid = cust.invoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
      return {
        id: cust.id, customerName: cust.customerName, tinNumber: cust.tinNumber, balance: cust.balance,
        totalPurchase: cust.totalPurchase, totalPayed: cust.totalPayed,
        uncollectedCheque: cust.uncollectedCheque, bouncedCheques: cust.bouncedCheques,
        totalInvoiced, totalPaid, invoiceCount: cust.invoices.length
      };
    });

    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate customer report' });
  }
}

export async function getEmployeeReport(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const where: any = {};
    if (startDate) where.invoiceDate = { ...where.invoiceDate, gte: new Date(startDate) };
    if (endDate) where.invoiceDate = { ...where.invoiceDate, lte: new Date(endDate) };

    const employees = await prisma.employee.findMany({
      include: {
        invoices: { where: { ...where, status: { not: 'Void' } }, include: { payments: true } }
      }
    });

    const report = employees.map(emp => ({
      id: emp.id,
      name: `${emp.firstName} ${emp.middleName} ${emp.lastName}`.trim(),
      totalSales: emp.invoices.reduce((s, inv) => s + (inv.amount || 0), 0),
      totalCollected: emp.invoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0),
      outstanding: emp.invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0),
      invoiceCount: emp.invoices.length
    }));

    res.json(report);
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate employee report' });
  }
}

export async function getOrderReport(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const where: any = {};
    if (startDate) where.createdAt = { ...where.createdAt, gte: new Date(startDate) };
    if (endDate) where.createdAt = { ...where.createdAt, lte: new Date(endDate) };

    const orders = await prisma.order.findMany({
      where,
      include: {
        customer: true,
        items: { include: { product: true } },
      },
      orderBy: { createdAt: 'desc' }
    });

    const usernames = [...new Set(orders.map(o => o.createdBy).filter(Boolean))] as string[];
    const users = await prisma.user.findMany({
      where: { username: { in: usernames } },
      include: { employee: true }
    }) as any[];
    const userMap = new Map(users.map((u: any) => [u.username, u.employee]));

    const enriched = orders.map(order => ({
      ...order,
      customerName: order.customer.customerName,
      salesRep: order.createdBy ? (userMap.get(order.createdBy) || null) : null,
    }));

    const totalOrders = orders.length;
    const totalAmount = orders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const completedAmount = orders.filter(o => o.status === 'Completed').reduce((s, o) => s + (o.totalAmount || 0), 0);

    const byStatus: Record<string, { count: number; total: number }> = {};
    orders.forEach(o => {
      if (!byStatus[o.status]) byStatus[o.status] = { count: 0, total: 0 };
      byStatus[o.status].count++;
      byStatus[o.status].total += o.totalAmount || 0;
    });

    res.json({ orders: enriched, summary: { totalOrders, totalAmount, completedAmount, byStatus } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate order report' });
  }
}

export async function getProcurementReport(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const where: any = {};
    if (startDate) where.orderDate = { ...where.orderDate, gte: new Date(startDate) };
    if (endDate) where.orderDate = { ...where.orderDate, lte: new Date(endDate) };

    const pos = await prisma.purchaseOrder.findMany({
      where,
      include: {
        supplier: true,
        items: { include: { product: true, receiptItems: true } },
        receipts: { include: { items: true } },
      },
      orderBy: { orderDate: 'desc' },
    });

    // Supplier-level aggregation
    const supplierMap: Record<number, {
      supplierId: number; supplierName: string; tinNumber: string | null;
      poCount: number; totalOrdered: number; totalReceived: number;
      onTimeCount: number; lateCount: number; pendingCount: number;
    }> = {};

    pos.forEach(po => {
      const sid = po.supplierId;
      if (!supplierMap[sid]) {
        supplierMap[sid] = {
          supplierId: sid,
          supplierName: po.supplier.name,
          tinNumber: po.supplier.tinNumber ?? null,
          poCount: 0, totalOrdered: 0, totalReceived: 0,
          onTimeCount: 0, lateCount: 0, pendingCount: 0,
        };
      }
      const s = supplierMap[sid];
      s.poCount++;
      s.totalOrdered += po.totalAmount || 0;
      const receivedValue = po.items.reduce((sum, item) => sum + item.receivedQuantity * item.purchasePrice, 0);
      s.totalReceived += receivedValue;
      if (po.status === 'Received') {
        const lastReceipt = po.receipts.sort((a, b) => new Date(b.receivedDate).getTime() - new Date(a.receivedDate).getTime())[0];
        if (po.expectedDate && lastReceipt) {
          if (new Date(lastReceipt.receivedDate) <= new Date(po.expectedDate)) s.onTimeCount++;
          else s.lateCount++;
        } else {
          s.onTimeCount++;
        }
      } else if (['Draft', 'Sent', 'Partial_Received'].includes(po.status)) {
        s.pendingCount++;
      }
    });

    // GRN variance: per PO, per product: ordered vs received
    const grnVariance = pos.map(po => ({
      poId: po.id,
      poNumber: po.poNumber,
      supplierName: po.supplier.name,
      orderDate: po.orderDate,
      expectedDate: po.expectedDate,
      status: po.status,
      items: po.items.map(item => ({
        productId: item.productId,
        productName: item.product.name,
        sku: item.product.sku,
        orderedQty: item.quantity,
        receivedQty: item.receivedQuantity,
        variance: item.receivedQuantity - item.quantity,
        purchasePrice: item.purchasePrice,
        orderedValue: item.quantity * item.purchasePrice,
        receivedValue: item.receivedQuantity * item.purchasePrice,
      })),
    }));

    // Price history: per product, all receipt items sorted by date
    const priceHistory: Record<number, { productId: number; productName: string; sku: string; history: { date: Date; supplierName: string; qty: number; price: number }[] }> = {};
    pos.forEach(po => {
      po.receipts.forEach(receipt => {
        receipt.items.forEach((ri: any) => {
          const item = po.items.find(i => i.id === ri.purchaseOrderItemId);
          if (!item) return;
          if (!priceHistory[ri.productId]) {
            priceHistory[ri.productId] = {
              productId: ri.productId,
              productName: item.product.name,
              sku: item.product.sku,
              history: [],
            };
          }
          priceHistory[ri.productId].history.push({
            date: receipt.receivedDate,
            supplierName: po.supplier.name,
            qty: ri.quantity,
            price: ri.purchasePrice,
          });
        });
      });
    });
    Object.values(priceHistory).forEach(p => p.history.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));

    res.json({
      purchaseOrders: pos.map(po => ({
        id: po.id,
        poNumber: po.poNumber,
        supplierName: po.supplier.name,
        status: po.status,
        orderDate: po.orderDate,
        expectedDate: po.expectedDate,
        totalAmount: po.totalAmount,
        itemCount: po.items.length,
        receiptCount: po.receipts.length,
        receivedValue: po.items.reduce((s, i) => s + i.receivedQuantity * i.purchasePrice, 0),
        fulfilmentPct: po.totalAmount > 0
          ? po.items.reduce((s, i) => s + i.receivedQuantity * i.purchasePrice, 0) / po.totalAmount * 100
          : 0,
      })),
      supplierPerformance: Object.values(supplierMap),
      grnVariance,
      priceHistory: Object.values(priceHistory),
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate procurement report' });
  }
}

export async function getDashboardReport(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const overdueOnly = req.query.overdueOnly === 'true';

    const invoiceWhere: any = { status: { not: 'Void' } };
    if (startDate) invoiceWhere.invoiceDate = { ...invoiceWhere.invoiceDate, gte: new Date(startDate) };
    if (endDate) invoiceWhere.invoiceDate = { ...invoiceWhere.invoiceDate, lte: new Date(endDate) };

    const invoices = await prisma.invoice.findMany({
      where: invoiceWhere,
      include: { customer: true, salesRep: true, payments: true },
      orderBy: { invoiceDate: 'desc' }
    });

    let filteredInvoices = invoices;
    if (overdueOnly) {
      filteredInvoices = invoices.filter(i => i.remainingPayment > 0 && i.paymentDate && new Date(i.paymentDate) < new Date());
    }

    const customers = await prisma.customer.findMany({
      orderBy: { balance: 'desc' },
      include: { invoices: { where: { status: { not: 'Void' } }, include: { payments: true } } }
    });

    const employees = await prisma.employee.findMany({
      include: { invoices: { where: { status: { not: 'Void' } }, include: { payments: true } } }
    });

    const banks = await prisma.bank.findMany();

    const totalAmount = filteredInvoices.reduce((sum, inv) => sum + (inv.amount || 0), 0);
    const totalRemaining = filteredInvoices.reduce((sum, inv) => sum + (inv.remainingPayment || 0), 0);
    const totalPaid = filteredInvoices.reduce((sum, inv) => sum + (inv.totalPayed || 0), 0);
    const totalUncollected = filteredInvoices.reduce((sum, inv) => sum + (inv.uncollectedPayment || 0), 0);
    const overdueCount = filteredInvoices.filter(i => i.remainingPayment > 0 && i.paymentDate && new Date(i.paymentDate) < new Date()).length;
    const invoiceCount = filteredInvoices.length;

    const customerBreakdowns = customers.map(cust => ({
      id: cust.id, customerName: cust.customerName, tinNumber: cust.tinNumber,
      totalRemaining: cust.balance || 0,
      totalAmount: cust.invoices.reduce((s, inv) => s + (inv.amount || 0), 0),
      invoiceCount: cust.invoices.length
    }));

    const employeeBreakdowns = employees.map(emp => ({
      id: emp.id,
      employeeName: `${emp.firstName} ${emp.middleName} ${emp.lastName}`.trim(),
      idNumber: emp.idNumber,
      totalRemaining: emp.invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0),
      totalAmount: emp.invoices.reduce((s, inv) => s + (inv.amount || 0), 0),
      invoiceCount: emp.invoices.length
    }));

    const bankBreakdowns = banks.map(bank => {
      const bankPayments = invoices.flatMap(inv => inv.payments).filter(p => p.bank === bank.bankName);
      return {
        bankName: bank.bankName,
        totalCollected: bankPayments.filter(p => p.status === 'Collected').reduce((s, p) => s + (p.amount || 0), 0),
        totalUncollected: bankPayments.filter(p => p.status === 'Uncollected').reduce((s, p) => s + (p.amount || 0), 0),
        paymentCount: bankPayments.length
      };
    });

    res.json({
      summary: { totalAmount, totalRemaining, totalPaid, totalUncollected, overdueCount, invoiceCount },
      invoices,
      customers: customerBreakdowns,
      employees: employeeBreakdowns,
      banks: bankBreakdowns
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate dashboard report' });
  }
}
