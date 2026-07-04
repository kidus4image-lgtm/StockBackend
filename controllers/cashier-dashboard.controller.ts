import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getCashierDashboard(req: AuthenticatedRequest, res: Response) {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const username = req.user?.username;

    const pendingOrders = await prisma.order.findMany({
      where: { status: 'Store_Confirmed' },
      include: { customer: true, items: { include: { product: true } } },
      orderBy: { createdAt: 'asc' }
    });

    const todayConfirmedOrders = await prisma.order.findMany({
      where: {
        cashierConfirmedBy: username,
        status: 'Completed'
      },
      include: { customer: true },
      orderBy: { updatedAt: 'desc' }
    });
    const todayConfirmed = todayConfirmedOrders.filter(o => {
      const updated = new Date(o.updatedAt);
      return updated >= startOfToday && updated <= endOfToday;
    });

    const allInvoices = await prisma.invoice.findMany({
      where: { status: { not: 'Void' } },
      include: { customer: true, payments: true },
      orderBy: { createdAt: 'desc' }
    });

    const allPayments = allInvoices.flatMap(inv =>
      inv.payments.map(p => ({
        ...p,
        invoiceNumber: inv.invoiceNumber,
        invoiceId: inv.id,
        customerName: inv.customer?.customerName || 'Unknown',
        customerId: inv.customerId
      }))
    );

    const todayPayments = allPayments.filter(p => {
      const received = p.receivedDate || p.createdAt;
      return received && new Date(received) >= startOfToday && new Date(received) <= endOfToday;
    });

    const todayCash = todayPayments.filter(p => p.paymentMethod === 'Cash').reduce((s, p) => s + p.amount, 0);
    const todayCheque = todayPayments.filter(p => p.paymentMethod === 'Cheque').reduce((s, p) => s + p.amount, 0);

    const monthPayments = allPayments.filter(p => {
      const received = p.receivedDate || p.createdAt;
      return received && new Date(received) >= startOfMonth && new Date(received) <= endOfMonth;
    });
    const monthCash = monthPayments.filter(p => p.paymentMethod === 'Cash').reduce((s, p) => s + p.amount, 0);
    const monthCheque = monthPayments.filter(p => p.paymentMethod === 'Cheque').reduce((s, p) => s + p.amount, 0);

    const chequesPendingDeposit = allPayments.filter(p =>
      p.paymentMethod === 'Cheque' && p.status === 'Uncollected'
    );

    const monthlyConfirmTrend = [];
    for (let m = 6; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthOrders = todayConfirmedOrders.filter(o => {
        const updated = new Date(o.updatedAt);
        return updated >= start && updated <= end;
      });
      const monthPay = monthPayments.filter(p => {
        const received = p.receivedDate || p.createdAt;
        return received && new Date(received) >= start && new Date(received) <= end;
      });
      monthlyConfirmTrend.push({
        month: start.toLocaleString('default', { month: 'short' }),
        confirmations: monthOrders.length,
        ordersValue: monthOrders.reduce((s, o) => s + (o.totalAmount || 0), 0),
        cashCollected: monthPay.filter(p => p.paymentMethod === 'Cash').reduce((s, p) => s + p.amount, 0),
        chequeCollected: monthPay.filter(p => p.paymentMethod === 'Cheque').reduce((s, p) => s + p.amount, 0)
      });
    }

    const recentPayments = allPayments.slice(0, 10).map(p => ({
      id: p.id,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      status: p.status,
      bank: p.bank,
      chequeNumber: p.chequeNumber,
      customerName: p.customerName,
      invoiceNumber: p.invoiceNumber,
      receivedDate: (p.receivedDate || p.createdAt)?.toISOString()
    }));

    const overdueInvoices = allInvoices.filter(inv => {
      if (inv.remainingPayment <= 0 || inv.status === 'Paid') return false;
      if (!inv.paymentDate) return false;
      return inv.paymentDate < startOfToday;
    }).map(inv => {
      const daysOverdue = Math.ceil((startOfToday.getTime() - new Date(inv.paymentDate!).getTime()) / (1000 * 60 * 60 * 24));
      return {
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customer?.customerName || 'Unknown',
        customerId: inv.customerId,
        amount: inv.amount,
        remainingPayment: inv.remainingPayment,
        paymentDate: inv.paymentDate?.toISOString() || null,
        invoiceDate: inv.invoiceDate?.toISOString() || null,
        daysOverdue,
        salesType: inv.salesType
      };
    }).sort((a, b) => b.daysOverdue - a.daysOverdue);

    const totalOverdueAmount = overdueInvoices.reduce((s, inv) => s + inv.remainingPayment, 0);
    const criticalOverdue = overdueInvoices.filter(inv => inv.daysOverdue > 30);
    const criticalOverdueAmount = criticalOverdue.reduce((s, inv) => s + inv.remainingPayment, 0);

    res.json({
      summary: {
        pendingOrdersCount: pendingOrders.length,
        pendingOrdersValue: pendingOrders.reduce((s, o) => s + (o.totalAmount || 0), 0),
        todayConfirmedCount: todayConfirmed.length,
        todayConfirmedValue: todayConfirmed.reduce((s, o) => s + (o.totalAmount || 0), 0),
        todayCash,
        todayCheque,
        todayTotalPayments: todayCash + todayCheque,
        monthCash,
        monthCheque,
        monthTotalPayments: monthCash + monthCheque,
        chequesPendingDepositCount: chequesPendingDeposit.length,
        chequesPendingDepositValue: chequesPendingDeposit.reduce((s, p) => s + p.amount, 0),
        overdueCount: overdueInvoices.length,
        totalOverdueAmount,
        criticalOverdueCount: criticalOverdue.length,
        criticalOverdueAmount
      },
      pendingOrders: pendingOrders.slice(0, 15).map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer?.customerName || 'Unknown',
        totalAmount: o.totalAmount,
        salesType: o.salesType,
        createdAt: o.createdAt.toISOString(),
        itemCount: o.items.length
      })),
      todayConfirmedOrders: todayConfirmed.slice(0, 10).map(o => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer?.customerName || 'Unknown',
        totalAmount: o.totalAmount,
        confirmedAt: o.updatedAt.toISOString()
      })),
      recentPayments,
      chequesPendingDeposit: chequesPendingDeposit.slice(0, 10).map(p => ({
        id: p.id,
        amount: p.amount,
        chequeNumber: p.chequeNumber,
        bank: p.bank,
        dueDate: p.dueDate?.toISOString() || null,
        customerName: p.customerName,
        invoiceNumber: p.invoiceNumber
      })),
      overdueInvoices: overdueInvoices.slice(0, 15),
      monthlyConfirmTrend
    });
  } catch (err) {
    console.error('Cashier dashboard error:', err);
    res.status(500).json({ error: 'Failed to fetch cashier dashboard data' });
  }
}
