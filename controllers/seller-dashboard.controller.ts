import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getSellerDashboard(req: AuthenticatedRequest, res: Response) {
  try {
    const userRole = req.user?.role?.toLowerCase();
    if (userRole !== 'sales_user' && userRole !== 'admin' && userRole !== 'manager') {
      return res.status(403).json({ error: 'Forbidden: Sales user access required' });
    }

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    let salesRepId: number | null = null;
    const employee = await prisma.employee.findFirst({
      where: { users: { some: { id: req.user?.userId } } }
    });
    if (employee) salesRepId = employee.id;
    else return res.json({
      kpis: { totalCustomers: 0, totalOrdersThisMonth: 0, totalSalesThisMonth: 0, collectedThisMonth: 0, outstandingTotal: 0, overdueAmount: 0, avgDaysToCollect: 0 },
      pipeline: { pendingOrders: 0, awaitingConfirmation: 0, completedThisMonth: 0 },
      monthlyTrend: [], recentOrders: [], topCustomers: [],
      paymentBreakdown: { cash: 0, cheque: 0, collected: 0, uncollected: 0, bounced: 0 },
      followUps: [], collectionEfficiency: 0
    });

    const isSelf = userRole === 'sales_user';
    const employeeFilter = isSelf ? { salesRepId } : {};

    const orders = await prisma.order.findMany({
      where: isSelf ? {
        createdBy: req.user?.username
      } : {},
      include: { customer: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'desc' }
    });

    const invoices = await prisma.invoice.findMany({
      where: {
        ...employeeFilter,
        status: { not: 'Void' }
      },
      include: { customer: true, payments: true, salesRep: true },
      orderBy: { createdAt: 'desc' }
    });

    const customers = await prisma.customer.findMany({
      where: isSelf ? { salesRepId } : {},
      orderBy: { createdAt: 'desc' }
    });

    const totalCustomers = customers.length;

    const ordersThisMonth = orders.filter(o => {
      const d = new Date(o.createdAt);
      return d >= startOfMonth && d <= endOfMonth;
    });

    const invoicesThisMonth = invoices.filter(inv => {
      if (!inv.invoiceDate) return false;
      return inv.invoiceDate >= startOfMonth && inv.invoiceDate <= endOfMonth;
    });

    const totalSalesThisMonth = invoicesThisMonth.reduce((s, inv) => s + (inv.amount || 0), 0);
    const collectedThisMonth = invoicesThisMonth.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
    const outstandingTotal = invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0);

    let overdueAmount = 0;
    let totalDays = 0;
    let countWithDays = 0;
    for (const inv of invoices) {
      if (inv.remainingPayment > 0 && inv.paymentDate && inv.paymentDate < startOfToday) {
        overdueAmount += inv.remainingPayment;
      }
      if (inv.paymentDate && inv.invoiceDate) {
        const days = Math.ceil((inv.paymentDate.getTime() - inv.invoiceDate.getTime()) / (1000 * 60 * 60 * 24));
        if (days >= 0) { totalDays += days; countWithDays++; }
      }
    }
    const avgDaysToCollect = countWithDays > 0 ? Math.round(totalDays / countWithDays) : 0;

    const pendingOrders = orders.filter(o => o.status === 'Pending').length;
    const awaitingConfirmation = orders.filter(o =>
      o.status === 'Manager_Approved' || o.status === 'Finance_Approved'
    ).length;
    const completedThisMonth = ordersThisMonth.filter(o => o.status === 'Completed').length;

    const monthlyTrend = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthInvs = invoices.filter(inv => {
        if (!inv.invoiceDate) return false;
        return inv.invoiceDate >= start && inv.invoiceDate <= end;
      });
      const monthOrders = orders.filter(o => {
        const od = new Date(o.createdAt);
        return od >= start && od <= end;
      });
      monthlyTrend.push({
        month: start.toLocaleString('default', { month: 'short' }),
        sales: monthInvs.reduce((s, inv) => s + (inv.amount || 0), 0),
        collected: monthInvs.reduce((s, inv) => s + (inv.totalPayed || 0), 0),
        outstanding: monthInvs.reduce((s, inv) => s + (inv.remainingPayment || 0), 0),
        orderCount: monthOrders.length
      });
    }

    const recentOrders = orders.slice(0, 10).map(o => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customer.customerName,
      amount: o.totalAmount,
      status: o.status,
      createdAt: o.createdAt.toISOString()
    }));

    const customerSales = new Map<number, { name: string; totalSales: number; outstanding: number; lastInvoiceDate: Date | null }>();
    for (const inv of invoices) {
      if (!inv.customer) continue;
      const existing = customerSales.get(inv.customerId) || {
        name: inv.customer.customerName,
        totalSales: 0,
        outstanding: 0,
        lastInvoiceDate: null as Date | null
      };
      existing.totalSales += inv.amount || 0;
      existing.outstanding += inv.remainingPayment || 0;
      if (inv.invoiceDate && (!existing.lastInvoiceDate || inv.invoiceDate > existing.lastInvoiceDate)) {
        existing.lastInvoiceDate = inv.invoiceDate;
      }
      customerSales.set(inv.customerId, existing);
    }
    const topCustomers = Array.from(customerSales.entries())
      .map(([id, data]) => ({ id, ...data, lastInvoiceDate: data.lastInvoiceDate?.toISOString() || null }))
      .sort((a, b) => b.totalSales - a.totalSales)
      .slice(0, 5);

    let cash = 0, cheque = 0, collected = 0, uncollected = 0, bounced = 0;
    for (const inv of invoices) {
      for (const p of inv.payments) {
        if (p.paymentMethod === 'Cash') cash += p.amount;
        else cheque += p.amount;
        if (p.status === 'Collected') collected += p.amount;
        else if (p.status === 'Uncollected') uncollected += p.amount;
        else if (p.status === 'Bounced') bounced += p.amount;
      }
    }

    const followUps: Array<{ customerId: number; customerName: string; amountDue: number; daysOverdue: number; lastPaymentDate: string | null }> = [];
    for (const inv of invoices) {
      if (inv.remainingPayment > 0 && inv.paymentDate && inv.paymentDate < startOfToday && inv.customer) {
        const daysOverdue = Math.ceil((startOfToday.getTime() - inv.paymentDate.getTime()) / (1000 * 60 * 60 * 24));
        const existing = followUps.find(f => f.customerId === inv.customerId);
        if (existing) {
          existing.amountDue += inv.remainingPayment;
          existing.daysOverdue = Math.max(existing.daysOverdue, daysOverdue);
        } else {
          const lastPayment = inv.payments.length > 0
            ? inv.payments.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0]
            : null;
          followUps.push({
            customerId: inv.customerId,
            customerName: inv.customer.customerName,
            amountDue: inv.remainingPayment,
            daysOverdue,
            lastPaymentDate: lastPayment?.receivedDate?.toISOString() || lastPayment?.createdAt?.toISOString() || null
          });
        }
      }
    }
    followUps.sort((a, b) => b.daysOverdue - a.daysOverdue);

    const totalPayable = invoices.reduce((s, inv) => s + (inv.amount || 0), 0);
    const totalCollected = invoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
    const collectionEfficiency = totalPayable > 0 ? Math.round((totalCollected / totalPayable) * 100) : 0;

    res.json({
      kpis: {
        totalCustomers,
        totalOrdersThisMonth: ordersThisMonth.length,
        totalSalesThisMonth,
        collectedThisMonth,
        outstandingTotal,
        overdueAmount,
        avgDaysToCollect
      },
      pipeline: { pendingOrders, awaitingConfirmation, completedThisMonth },
      monthlyTrend,
      recentOrders,
      topCustomers,
      paymentBreakdown: { cash, cheque, collected, uncollected, bounced },
      followUps,
      collectionEfficiency
    });
  } catch (err) {
    console.error('Seller dashboard error:', err);
    res.status(500).json({ error: 'Failed to fetch seller dashboard data' });
  }
}

export async function getActivityFeed(req: AuthenticatedRequest, res: Response) {
  try {
    const userRole = req.user?.role?.toLowerCase();
    if (userRole !== 'sales_user') {
      return res.status(403).json({ error: 'Forbidden: Sales user access required' });
    }

    let salesRepId: number | null = null;
    const employee = await prisma.employee.findFirst({
      where: { users: { some: { id: req.user?.userId } } }
    });
    if (employee) salesRepId = employee.id;
    else return res.json({ activities: [] });

    const activities: Array<{
      type: string;
      description: string;
      customerName: string;
      timestamp: string;
      amount?: number;
      link?: string;
    }> = [];

    const orders = await prisma.order.findMany({
      where: { createdBy: req.user?.username },
      include: { customer: true },
      orderBy: { createdAt: 'desc' },
      take: 20
    });
    for (const o of orders) {
      activities.push({
        type: 'order',
        description: `Created order ${o.orderNumber}`,
        customerName: o.customer.customerName,
        timestamp: o.createdAt.toISOString(),
        amount: o.totalAmount,
        link: `/orders/${o.id}`
      });
    }

    const invoices = await prisma.invoice.findMany({
      where: { salesRepId, status: { not: 'Void' } },
      include: { customer: true, payments: true },
      orderBy: { createdAt: 'desc' },
      take: 20
    });
    for (const inv of invoices) {
      activities.push({
        type: 'invoice',
        description: `Invoice ${inv.invoiceNumber} — ${inv.status}`,
        customerName: inv.customer?.customerName || 'Unknown',
        timestamp: (inv.createdAt || new Date()).toISOString(),
        amount: inv.amount,
        link: `/invoices/${inv.id}`
      });
      for (const p of inv.payments) {
        activities.push({
          type: 'payment',
          description: `Payment of $${p.amount} via ${p.paymentMethod}${p.chequeNumber ? ` (${p.chequeNumber})` : ''} — ${p.status}`,
          customerName: inv.customer?.customerName || 'Unknown',
          timestamp: (p.receivedDate || p.createdAt || new Date()).toISOString(),
          amount: p.amount,
          link: `/invoices/${inv.id}`
        });
      }
    }

    activities.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
    activities.splice(0, 50);

    res.json({ activities });
  } catch (err) {
    console.error('Activity feed error:', err);
    res.status(500).json({ error: 'Failed to fetch activity feed' });
  }
}
