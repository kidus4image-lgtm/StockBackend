import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';
import { createInvoice, updateInvoice, deleteInvoice, voidInvoice } from '../services/invoice.service';
import { enrichInvoicesWithStatus } from '../utils/date';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const sortBy = req.query.sortBy as string | undefined;
    const sortOrder = req.query.sortOrder as string | undefined;
    const userRole = req.user?.role?.toLowerCase();
    const orderBy: any = {};
    if (sortBy === 'paymentDate') {
      orderBy.paymentDate = sortOrder === 'asc' ? 'asc' : 'desc';
    } else {
      orderBy.id = 'desc';
    }
    let where: any = {};
    if (userRole === 'sales_user') {
      const employee = await prisma.employee.findFirst({
        where: { users: { some: { id: req.user?.userId } } }
      });
      if (employee) where.salesRepId = employee.id;
      else return res.json([]);
    }
    const invoices = await prisma.invoice.findMany({
      where: Object.keys(where).length ? where : undefined,
      include: { customer: true, payments: true, salesRep: true },
      orderBy
    });
    const enriched = enrichInvoicesWithStatus(invoices);
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch invoices' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: { customer: true, payments: { include: { invoice: true } }, salesRep: true }
    });
    if (!invoice) return res.status(404).json({ error: 'Invoice not found' });
    res.json(invoice);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch invoice' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const newInvoice = await createInvoice(req.body);
    const full = await prisma.invoice.findUnique({
      where: { id: newInvoice.id },
      include: { customer: true, payments: true, salesRep: true }
    });
    res.status(201).json(full);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to create invoice' });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const updated = await updateInvoice(id, req.body);
    const full = await prisma.invoice.findUnique({
      where: { id: updated.id },
      include: { customer: true, payments: true, salesRep: true }
    });
    res.json(full);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update invoice' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    await deleteInvoice(id);
    res.json({ message: 'Invoice deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to delete invoice' });
  }
}

export async function voidCtrl(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const voided = await voidInvoice(id);
    res.json(voided);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to void invoice' });
  }
}

export async function getFiltered(req: AuthenticatedRequest, res: Response) {
  try {
    const statusFilter = req.query.statusFilter as string | undefined;
    const employeeId = req.query.employeeId as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const customerName = req.query.customerName as string | undefined;
    const salesType = req.query.salesType as string | undefined;
    const where: any = {};

    if (statusFilter === 'overdue') {
      where.status = { not: 'Void' };
      where.remainingPayment = { gt: 0 };
      where.paymentDate = { lt: new Date() };
    } else if (statusFilter === 'critical') {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      where.status = { not: 'Void' };
      where.remainingPayment = { gt: 0 };
      where.paymentDate = { lt: sevenDaysAgo };
    } else if (statusFilter === 'today') {
      const today = new Date();
      const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0);
      const endOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 23, 59, 59, 999);
      where.status = { not: 'Void' };
      where.remainingPayment = { gt: 0 };
      where.paymentDate = { gte: startOfToday, lte: endOfToday };
    } else if (statusFilter === 'thisWeek') {
      const now = new Date();
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
      const endOfWeek = new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000 + 23 * 60 * 60 * 1000 + 59 * 60 * 1000 + 59 * 1000);
      where.status = { not: 'Void' };
      where.remainingPayment = { gt: 0 };
      where.paymentDate = { gte: startOfWeek, lte: endOfWeek };
    } else if (statusFilter === 'paid') {
      where.status = 'Paid';
    } else if (statusFilter === 'active') {
      where.status = 'Active';
    } else {
      where.status = { not: 'Void' };
    }

    if (employeeId) where.salesRepId = parseInt(employeeId as string);
    if (startDate) where.invoiceDate = { ...where.invoiceDate, gte: new Date(startDate as string) };
    if (endDate) where.invoiceDate = { ...where.invoiceDate, lte: new Date(endDate as string) };
    if (salesType) where.salesType = salesType;
    if (customerName) where.customer = { customerName: { contains: customerName as string, mode: 'insensitive' } };

    const invoices = await prisma.invoice.findMany({
      where,
      include: { customer: true, payments: true, salesRep: true },
      orderBy: { id: 'desc' }
    });
    const enriched = enrichInvoicesWithStatus(invoices);
    res.json(enriched);
  } catch (err) {
    res.status(500).json({ error: 'Failed to filter invoices' });
  }
}

export async function getDashboardStats(req: AuthenticatedRequest, res: Response) {
  try {
    const userRole = req.user?.role?.toLowerCase();
    let baseWhere: any = { status: { not: 'Void' } };
    if (userRole === 'sales_user') {
      const employee = await prisma.employee.findFirst({
        where: { users: { some: { id: req.user?.userId } } }
      });
      if (employee) baseWhere.salesRepId = employee.id;
      else {
        return res.json(emptyInvoiceDashboard());
      }
    }

    const invoices = await prisma.invoice.findMany({
      where: baseWhere,
      include: { customer: true, payments: true, salesRep: true },
      orderBy: { id: 'desc' }
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const day = now.getDay();
    const diff = now.getDate() - day + (day === 0 ? -6 : 1);
    const startOfWeek = new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek.getTime() + 6 * 24 * 60 * 60 * 1000 + 23 * 60 * 60 * 1000 + 59 * 60 * 60 * 1000 + 59 * 1000);

    const enriched = enrichInvoicesWithStatus(invoices);

    const totalInvoiced = enriched.reduce((s, inv) => s + (inv.amount || 0), 0);
    const totalCollected = enriched.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
    const totalOutstanding = enriched.reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
    const totalUncollected = enriched.filter(inv => inv.remainingPayment > 0).reduce((s, inv) => s + (inv.remainingPayment || 0), 0);

    const overdueAmount = enriched
      .filter(inv => inv.remainingPayment > 0 && inv.paymentDate && new Date(inv.paymentDate) < startOfToday)
      .reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
    const criticalAmount = enriched
      .filter(inv => {
        if (inv.remainingPayment <= 0 || !inv.paymentDate) return false;
        const dueDate = new Date(inv.paymentDate);
        const daysLate = Math.ceil((startOfToday.getTime() - dueDate.getTime()) / (1000 * 60 * 60 * 24));
        return daysLate > 7;
      })
      .reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
    const dueTodayAmount = enriched
      .filter(inv => {
        if (inv.remainingPayment <= 0 || !inv.paymentDate) return false;
        const d = new Date(inv.paymentDate);
        return d >= startOfToday && d <= endOfToday;
      })
      .reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
    const dueThisWeekAmount = enriched
      .filter(inv => {
        if (inv.remainingPayment <= 0 || !inv.paymentDate) return false;
        const d = new Date(inv.paymentDate);
        return d > endOfToday && d <= endOfWeek;
      })
      .reduce((s, inv) => s + (inv.remainingPayment || 0), 0);

    const thisMonthInvoiced = enriched
      .filter(inv => {
        if (!inv.invoiceDate) return false;
        const d = new Date(inv.invoiceDate);
        return d >= startOfMonth && d <= endOfMonth;
      })
      .reduce((s, inv) => s + (inv.amount || 0), 0);
    const thisMonthCollected = enriched
      .filter(inv => {
        if (!inv.invoiceDate) return false;
        const d = new Date(inv.invoiceDate);
        return d >= startOfMonth && d <= endOfMonth;
      })
      .reduce((s, inv) => s + (inv.totalPayed || 0), 0);

    const todayCount = enriched.filter(inv => {
      if (!inv.invoiceDate) return false;
      const d = new Date(inv.invoiceDate);
      return d >= startOfToday && d <= endOfToday;
    }).length;

    const byStatusMap: Record<string, { count: number; total: number; outstanding: number }> = {};
    for (const inv of enriched) {
      const s = inv.computedStatus || inv.status || 'Unknown';
      if (!byStatusMap[s]) byStatusMap[s] = { count: 0, total: 0, outstanding: 0 };
      byStatusMap[s].count += 1;
      byStatusMap[s].total += inv.amount || 0;
      byStatusMap[s].outstanding += inv.remainingPayment || 0;
    }
    const byStatus = Object.entries(byStatusMap).map(([status, data]) => ({ status, ...data }));

    const bySalesTypeMap: Record<string, { count: number; total: number; collected: number; outstanding: number }> = {};
    for (const inv of enriched) {
      const key = inv.salesType || 'Unspecified';
      if (!bySalesTypeMap[key]) bySalesTypeMap[key] = { count: 0, total: 0, collected: 0, outstanding: 0 };
      bySalesTypeMap[key].count += 1;
      bySalesTypeMap[key].total += inv.amount || 0;
      bySalesTypeMap[key].collected += inv.totalPayed || 0;
      bySalesTypeMap[key].outstanding += inv.remainingPayment || 0;
    }
    const bySalesType = Object.entries(bySalesTypeMap).map(([type, data]) => ({ type, ...data }));

    const monthlyTrend: { month: string; count: number; total: number; collected: number; outstanding: number }[] = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthInvs = enriched.filter(inv => {
        if (!inv.invoiceDate) return false;
        const dt = new Date(inv.invoiceDate);
        return dt >= start && dt <= end;
      });
      monthlyTrend.push({
        month: start.toLocaleString('default', { month: 'short', year: '2-digit' }),
        count: monthInvs.length,
        total: monthInvs.reduce((s, inv) => s + (inv.amount || 0), 0),
        collected: monthInvs.reduce((s, inv) => s + (inv.totalPayed || 0), 0),
        outstanding: monthInvs.reduce((s, inv) => s + (inv.remainingPayment || 0), 0)
      });
    }

    const customerMap: Record<number, { name: string; count: number; total: number; outstanding: number; collected: number }> = {};
    for (const inv of enriched) {
      const cid = inv.customer?.id;
      if (!cid) continue;
      if (!customerMap[cid]) {
        customerMap[cid] = { name: inv.customer.customerName, count: 0, total: 0, outstanding: 0, collected: 0 };
      }
      customerMap[cid].count += 1;
      customerMap[cid].total += inv.amount || 0;
      customerMap[cid].outstanding += inv.remainingPayment || 0;
      customerMap[cid].collected += inv.totalPayed || 0;
    }
    const topCustomersByOutstanding = Object.values(customerMap)
      .sort((a, b) => b.outstanding - a.outstanding)
      .slice(0, 10);

    const repMap: Record<number, { name: string; count: number; total: number; outstanding: number; collected: number }> = {};
    for (const inv of enriched) {
      const rep = inv.salesRep;
      if (!rep) continue;
      if (!repMap[rep.id]) {
        repMap[rep.id] = { name: `${rep.firstName} ${rep.lastName}`.trim(), count: 0, total: 0, outstanding: 0, collected: 0 };
      }
      repMap[rep.id].count += 1;
      repMap[rep.id].total += inv.amount || 0;
      repMap[rep.id].outstanding += inv.remainingPayment || 0;
      repMap[rep.id].collected += inv.totalPayed || 0;
    }
    const topSalesReps = Object.values(repMap)
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);

    const aging = {
      current: { count: 0, total: 0 },
      days1to30: { count: 0, total: 0 },
      days31to60: { count: 0, total: 0 },
      days61to90: { count: 0, total: 0 },
      over90: { count: 0, total: 0 }
    };
    for (const inv of enriched) {
      if (inv.remainingPayment <= 0 || !inv.paymentDate) continue;
      const due = new Date(inv.paymentDate);
      const daysLate = Math.ceil((startOfToday.getTime() - due.getTime()) / (1000 * 60 * 60 * 24));
      if (daysLate <= 0) {
        aging.current.count += 1;
        aging.current.total += inv.remainingPayment || 0;
      } else if (daysLate <= 30) {
        aging.days1to30.count += 1;
        aging.days1to30.total += inv.remainingPayment || 0;
      } else if (daysLate <= 60) {
        aging.days31to60.count += 1;
        aging.days31to60.total += inv.remainingPayment || 0;
      } else if (daysLate <= 90) {
        aging.days61to90.count += 1;
        aging.days61to90.total += inv.remainingPayment || 0;
      } else {
        aging.over90.count += 1;
        aging.over90.total += inv.remainingPayment || 0;
      }
    }

    const recentInvoices = enriched.slice(0, 10).map(inv => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      amount: inv.amount,
      remainingPayment: inv.remainingPayment,
      totalPayed: inv.totalPayed,
      status: inv.status,
      computedStatus: inv.computedStatus,
      invoiceDate: inv.invoiceDate,
      paymentDate: inv.paymentDate,
      salesType: inv.salesType,
      customerName: inv.customer?.customerName,
      customerId: inv.customer?.id,
      salesRepName: inv.salesRep ? `${inv.salesRep.firstName} ${inv.salesRep.lastName}` : null
    }));

    res.json({
      totalInvoices: enriched.length,
      todayCount,
      thisMonthInvoiced,
      thisMonthCollected,
      totalInvoiced,
      totalCollected,
      totalOutstanding,
      totalUncollected,
      overdueAmount,
      criticalAmount,
      dueTodayAmount,
      dueThisWeekAmount,
      byStatus,
      bySalesType,
      monthlyTrend,
      topCustomersByOutstanding,
      topSalesReps,
      aging,
      recentInvoices
    });
  } catch (err: any) {
    console.error('Invoice dashboard stats error:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch invoice dashboard stats' });
  }
}

function emptyInvoiceDashboard() {
  return {
    totalInvoices: 0,
    todayCount: 0,
    thisMonthInvoiced: 0,
    thisMonthCollected: 0,
    totalInvoiced: 0,
    totalCollected: 0,
    totalOutstanding: 0,
    totalUncollected: 0,
    overdueAmount: 0,
    criticalAmount: 0,
    dueTodayAmount: 0,
    dueThisWeekAmount: 0,
    byStatus: [],
    bySalesType: [],
    monthlyTrend: [],
    topCustomersByOutstanding: [],
    topSalesReps: [],
    aging: {
      current: { count: 0, total: 0 },
      days1to30: { count: 0, total: 0 },
      days31to60: { count: 0, total: 0 },
      days61to90: { count: 0, total: 0 },
      over90: { count: 0, total: 0 }
    },
    recentInvoices: []
  };
}
