import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getCollectionPerformance(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;

    let salesRepId: number | null = null;
    const employee = await prisma.employee.findFirst({
      where: { users: { some: { id: req.user?.userId } } }
    });
    if (employee) salesRepId = employee.id;
    else return res.json({ monthlyData: [], summary: { totalSales: 0, totalCollected: 0, avgDaysToCollect: 0, overallCEI: 0 } });

    const where: any = { salesRepId, status: { not: 'Void' } };
    if (startDate) where.invoiceDate = { ...where.invoiceDate, gte: new Date(startDate) };
    if (endDate) where.invoiceDate = { ...where.invoiceDate, lte: new Date(endDate) };

    const invoices = await prisma.invoice.findMany({
      where,
      include: { payments: true },
      orderBy: { invoiceDate: 'asc' }
    });

    const now = new Date();
    const monthlyData = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);

      const monthInvs = invoices.filter(inv => {
        if (!inv.invoiceDate) return false;
        return inv.invoiceDate >= start && inv.invoiceDate <= end;
      });

      const totalSales = monthInvs.reduce((s, inv) => s + (inv.amount || 0), 0);
      const totalCollected = monthInvs.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
      const totalOutstanding = monthInvs.reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
      const cei = totalSales > 0 ? Math.round((totalCollected / totalSales) * 100) : 0;

      let totalDays = 0;
      let countDays = 0;
      for (const inv of monthInvs) {
        if (inv.paymentDate && inv.invoiceDate) {
          const days = Math.ceil((inv.paymentDate.getTime() - inv.invoiceDate.getTime()) / (1000 * 60 * 60 * 24));
          if (days >= 0) { totalDays += days; countDays++; }
        }
      }

      monthlyData.push({
        month: start.toLocaleString('default', { month: 'short', year: 'numeric' }),
        sales: totalSales,
        collected: totalCollected,
        outstanding: totalOutstanding,
        cei,
        avgDaysToCollect: countDays > 0 ? Math.round(totalDays / countDays) : 0,
        invoiceCount: monthInvs.length
      });
    }

    const totalSales = invoices.reduce((s, inv) => s + (inv.amount || 0), 0);
    const totalCollected = invoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
    const overallCEI = totalSales > 0 ? Math.round((totalCollected / totalSales) * 100) : 0;
    let totalDays = 0, countDays = 0;
    for (const inv of invoices) {
      if (inv.paymentDate && inv.invoiceDate) {
        const days = Math.ceil((inv.paymentDate.getTime() - inv.invoiceDate.getTime()) / (1000 * 60 * 60 * 24));
        if (days >= 0) { totalDays += days; countDays++; }
      }
    }

    res.json({
      monthlyData,
      summary: {
        totalSales,
        totalCollected,
        totalOutstanding: invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0),
        avgDaysToCollect: countDays > 0 ? Math.round(totalDays / countDays) : 0,
        overallCEI,
        totalInvoices: invoices.length
      }
    });
  } catch (err) {
    console.error('Collection performance report error:', err);
    res.status(500).json({ error: 'Failed to generate collection performance report' });
  }
}

export async function getCustomerAging(req: AuthenticatedRequest, res: Response) {
  try {
    let salesRepId: number | null = null;
    const employee = await prisma.employee.findFirst({
      where: { users: { some: { id: req.user?.userId } } }
    });
    if (employee) salesRepId = employee.id;
    else return res.json({ agingBuckets: [], customers: [] });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

    const invoices = await prisma.invoice.findMany({
      where: { salesRepId, status: { not: 'Void' }, remainingPayment: { gt: 0 } },
      include: { customer: true, payments: true },
      orderBy: { paymentDate: 'asc' }
    });

    const buckets = {
      current: { label: 'Current (0-30)', total: 0, count: 0 },
      overdue_31_60: { label: '31-60 Days', total: 0, count: 0 },
      overdue_61_90: { label: '61-90 Days', total: 0, count: 0 },
      overdue_90_plus: { label: '90+ Days', total: 0, count: 0 },
    };

    const customerMap = new Map<number, { name: string; current: number; days31_60: number; days61_90: number; days90Plus: number; totalOutstanding: number }>();

    for (const inv of invoices) {
      if (!inv.customer || !inv.paymentDate) continue;
      const diffDays = Math.ceil((startOfToday.getTime() - inv.paymentDate.getTime()) / (1000 * 60 * 60 * 24));

      let bucket: string;
      if (diffDays <= 0) { bucket = 'current'; }
      else if (diffDays <= 30) { bucket = 'current'; }
      else if (diffDays <= 60) { bucket = 'overdue_31_60'; }
      else if (diffDays <= 90) { bucket = 'overdue_61_90'; }
      else { bucket = 'overdue_90_plus'; }

      buckets[bucket as keyof typeof buckets].total += inv.remainingPayment;
      buckets[bucket as keyof typeof buckets].count++;

      const existing = customerMap.get(inv.customerId) || {
        name: inv.customer.customerName,
        current: 0, days31_60: 0, days61_90: 0, days90Plus: 0, totalOutstanding: 0
      };
      if (bucket === 'current') existing.current += inv.remainingPayment;
      else if (bucket === 'overdue_31_60') existing.days31_60 += inv.remainingPayment;
      else if (bucket === 'overdue_61_90') existing.days61_90 += inv.remainingPayment;
      else existing.days90Plus += inv.remainingPayment;
      existing.totalOutstanding += inv.remainingPayment;
      customerMap.set(inv.customerId, existing);
    }

    res.json({
      agingBuckets: Object.values(buckets),
      customers: Array.from(customerMap.entries()).map(([id, data]) => ({ id, ...data }))
    });
  } catch (err) {
    console.error('Customer aging report error:', err);
    res.status(500).json({ error: 'Failed to generate customer aging report' });
  }
}

export async function getOrderHistory(req: AuthenticatedRequest, res: Response) {
  try {
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const status = req.query.status as string | undefined;

    const where: any = { createdBy: req.user?.username };
    if (startDate) where.createdAt = { ...where.createdAt, gte: new Date(startDate) };
    if (endDate) where.createdAt = { ...where.createdAt, lte: new Date(endDate) };
    if (status) where.status = status;

    const orders = await prisma.order.findMany({
      where,
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            allocations: { include: { batch: true } }
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const totalAmount = orders.reduce((s, o) => s + (o.totalAmount || 0), 0);
    const statusBreakdown: Record<string, number> = {};
    for (const o of orders) {
      statusBreakdown[o.status] = (statusBreakdown[o.status] || 0) + 1;
    }

    res.json({
      orders,
      summary: {
        totalOrders: orders.length,
        totalAmount,
        statusBreakdown
      }
    });
  } catch (err) {
    console.error('Order history report error:', err);
    res.status(500).json({ error: 'Failed to generate order history report' });
  }
}

export async function getCommissionEstimate(req: AuthenticatedRequest, res: Response) {
  try {
    let salesRepId: number | null = null;
    const employee = await prisma.employee.findFirst({
      where: { users: { some: { id: req.user?.userId } } }
    });
    if (employee) salesRepId = employee.id;
    else return res.json({ commissions: [], totalEstimatedCommission: 0 });

    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const invoices = await prisma.invoice.findMany({
      where: { salesRepId, status: { not: 'Void' } },
      include: { customer: true, payments: true },
      orderBy: { createdAt: 'desc' }
    });

    const invoiceCommissions = invoices.map(inv => {
      const collected = inv.totalPayed || 0;
      const outstanding = inv.remainingPayment || 0;
      const estimatedRate = 0.02;
      const collectedCommission = collected * estimatedRate;
      const potentialCommission = outstanding * estimatedRate;
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        customerName: inv.customer?.customerName || 'Unknown',
        amount: inv.amount,
        collected,
        outstanding,
        collectedCommission: Math.round(collectedCommission * 100) / 100,
        potentialCommission: Math.round(potentialCommission * 100) / 100,
        invoiceDate: inv.invoiceDate?.toISOString() || null,
        status: inv.status
      };
    });

    const totalEstimatedCommission = invoiceCommissions.reduce((s, c) => s + c.collectedCommission, 0);

    res.json({
      commissions: invoiceCommissions,
      totalEstimatedCommission: Math.round(totalEstimatedCommission * 100) / 100,
      rate: 0.02,
      period: {
        from: startOfMonth.toISOString(),
        to: endOfMonth.toISOString()
      }
    });
  } catch (err) {
    console.error('Commission estimate error:', err);
    res.status(500).json({ error: 'Failed to generate commission estimate' });
  }
}
