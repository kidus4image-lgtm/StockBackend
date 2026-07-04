import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getStats(req: AuthenticatedRequest, res: Response) {
  try {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000 + 23 * 60 * 60 * 1000 + 59 * 60 * 1000 + 59 * 1000);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const userRole = req.user?.role?.toLowerCase();
    const isAdminOrManager = userRole === 'admin' || userRole === 'administrator' || userRole === 'manager';
    const isSalesUser = userRole === 'sales_user' || userRole === 'sales_person';
    const isFinance = userRole === 'finance';
    const isStoreUser = userRole === 'store_user';

    let commonWhere: any = {};
    if (isSalesUser) {
      const employee = await prisma.employee.findFirst({
        where: { users: { some: { id: req.user?.userId } } }
      });
      if (employee) commonWhere.salesRepId = employee.id;
      else return res.json({ invoices: { overdue: 0, critical: 0, today: 0, thisWeek: 0, monthlyPayment: 0 }, customers: 0, totalOutstanding: 0, totalReceivable: 0, monthlyData: [], roleSpecific: {} });
    }

    const allInvoices = await prisma.invoice.findMany({
      where: { ...commonWhere, status: { not: 'Void' } },
      include: { customer: true, payments: true, salesRep: true }
    });

    const totalOutstanding = allInvoices.reduce((sum, inv) => sum + (inv.remainingPayment || 0), 0);
    const totalReceivable = allInvoices.filter(inv => inv.remainingPayment > 0).reduce((sum, inv) => sum + (inv.remainingPayment || 0), 0);

    let overdue = 0, critical = 0, today = 0, thisWeek = 0;
    for (const inv of allInvoices) {
      if (inv.remainingPayment <= 0 || inv.status === 'Paid') continue;
      if (inv.paymentDate && inv.paymentDate < startOfToday) {
        const diffDays = Math.ceil((startOfToday.getTime() - inv.paymentDate.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays > 7) critical += inv.remainingPayment;
        else overdue += inv.remainingPayment;
      } else if (inv.paymentDate && inv.paymentDate >= startOfToday && inv.paymentDate <= endOfToday) {
        today += inv.remainingPayment;
      } else if (inv.paymentDate && inv.paymentDate > endOfToday && inv.paymentDate <= endOfWeek) {
        thisWeek += inv.remainingPayment;
      }
    }

    const monthlyInvoices = allInvoices.filter(inv => {
      if (!inv.invoiceDate) return false;
      return inv.invoiceDate >= startOfMonth && inv.invoiceDate <= endOfMonth;
    });
    const monthlyPayment = monthlyInvoices.reduce((sum, inv) => sum + (inv.remainingPayment || 0), 0);

    const customerCount = isAdminOrManager
      ? await prisma.customer.count()
      : await prisma.customer.count({ where: { salesRepId: isSalesUser ? commonWhere.salesRepId : undefined } });

    const monthlyData = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthInvoices = allInvoices.filter(inv => {
        if (!inv.invoiceDate) return false;
        return inv.invoiceDate >= start && inv.invoiceDate <= end;
      });
      monthlyData.push({
        month: start.toLocaleString('default', { month: 'short' }),
        total: monthInvoices.reduce((s, inv) => s + (inv.amount || 0), 0),
        collected: monthInvoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0),
        outstanding: monthInvoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0)
      });
    }

    const roleSpecific: any = {};
    if (isFinance || isAdminOrManager) {
      const allCustomers = await prisma.customer.findMany({ select: { id: true, customerName: true, totalPurchase: true, balance: true } });
      const topCustomers = allCustomers.sort((a, b) => (b.balance || 0) - (a.balance || 0)).slice(0, 5);
      roleSpecific.topCustomers = topCustomers;
    }
    if (isSalesUser || isAdminOrManager) {
      const employees = await prisma.employee.findMany({
        include: { invoices: { where: { status: { not: 'Void' } } } }
      });
      roleSpecific.salesPerformance = employees.map(emp => ({
        name: `${emp.firstName} ${emp.middleName} ${emp.lastName}`.trim(),
        totalSales: emp.invoices.reduce((s, inv) => s + (inv.amount || 0), 0),
        outstanding: emp.invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0)
      })).sort((a, b) => b.totalSales - a.totalSales);
    }
    if (isStoreUser || isAdminOrManager) {
      const invoices = await prisma.invoice.findMany({
        where: { status: 'Active', remainingPayment: { gt: 0 } },
        orderBy: { paymentDate: 'asc' },
        take: 10,
        include: { customer: true }
      });
      roleSpecific.pendingDeliveries = invoices.map(inv => ({
        invoiceId: inv.id,
        customer: inv.customer.customerName,
        amount: inv.remainingPayment,
        dueDate: inv.paymentDate
      }));
    }

    res.json({
      invoices: { overdue, critical, today, thisWeek, monthlyPayment },
      customers: customerCount,
      totalOutstanding,
      totalReceivable,
      monthlyData,
      roleSpecific
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch dashboard stats' });
  }
}
