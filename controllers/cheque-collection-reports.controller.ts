import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

// 1. Cheques Due Today
export async function getChequesDueToday(req: AuthenticatedRequest, res: Response) {
  try {
    const today = new Date();
    today.setHours(23, 59, 59, 999);

    const cheques = await prisma.payment.findMany({
      where: {
        paymentMethod: 'Cheque',
        status: 'Uncollected',
        dueDate: { lte: today }
      },
      include: { invoice: { include: { customer: true } } },
      orderBy: { dueDate: 'asc' }
    });

    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    res.json({ cheques, summary: { count: cheques.length, totalAmount } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch cheques due today' });
  }
}

// 2. Overdue for Deposit
export async function getOverdueForDeposit(req: AuthenticatedRequest, res: Response) {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const cheques = await prisma.payment.findMany({
      where: {
        paymentMethod: 'Cheque',
        status: 'Uncollected',
        dueDate: { lt: today }
      },
      include: { invoice: { include: { customer: true } } },
      orderBy: { dueDate: 'asc' }
    });

    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    const avgDaysOverdue = cheques.length > 0
      ? Math.round(cheques.reduce((s, c) => {
          if (!c.dueDate) return s;
          const diff = today.getTime() - new Date(c.dueDate).getTime();
          return s + Math.floor(diff / (1000 * 60 * 60 * 24));
        }, 0) / cheques.length)
      : 0;

    res.json({ cheques, summary: { count: cheques.length, totalAmount, avgDaysOverdue } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch overdue cheques' });
  }
}

// 3. Upcoming Maturity
export async function getUpcomingMaturity(req: AuthenticatedRequest, res: Response) {
  try {
    const days = parseInt(req.query.days as string) || 7;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const future = new Date(today);
    future.setDate(future.getDate() + days);

    const cheques = await prisma.payment.findMany({
      where: {
        paymentMethod: 'Cheque',
        status: 'Uncollected',
        dueDate: { gte: today, lte: future }
      },
      include: { invoice: { include: { customer: true } } },
      orderBy: { dueDate: 'asc' }
    });

    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    res.json({ cheques, summary: { count: cheques.length, totalAmount, daysAhead: days } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch upcoming maturity cheques' });
  }
}

// 4. Pending Clearance
export async function getPendingClearance(req: AuthenticatedRequest, res: Response) {
  try {
    const cheques = await prisma.payment.findMany({
      where: {
        paymentMethod: 'Cheque',
        status: 'Deposited'
      },
      include: { invoice: { include: { customer: true } } },
      orderBy: { depositDate: 'asc' }
    });

    const today = new Date();
    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    const avgDaysPending = cheques.length > 0
      ? Math.round(cheques.reduce((s, c) => {
          if (!c.depositDate) return s;
          const diff = today.getTime() - new Date(c.depositDate).getTime();
          return s + Math.floor(diff / (1000 * 60 * 60 * 24));
        }, 0) / cheques.length)
      : 0;

    res.json({ cheques, summary: { count: cheques.length, totalAmount, avgDaysPending } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch pending clearance cheques' });
  }
}

// 5. Bounced Cheques
export async function getBouncedCheques(req: AuthenticatedRequest, res: Response) {
  try {
    const { startDate, endDate, reason } = req.query;
    const where: any = {
      paymentMethod: 'Cheque',
      status: 'Bounced'
    };
    if (startDate || endDate) {
      where.bouncedDate = {};
      if (startDate) where.bouncedDate.gte = new Date(startDate as string);
      if (endDate) where.bouncedDate.lte = new Date(endDate as string);
    }
    if (reason) where.bounceReason = reason;

    const cheques = await prisma.payment.findMany({
      where,
      include: { invoice: { include: { customer: true, salesRep: true } } },
      orderBy: { bouncedDate: 'desc' }
    });

    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    const byReason = cheques.reduce((acc: Record<string, { count: number; amount: number }>, c) => {
      const r = c.bounceReason || 'Unknown';
      if (!acc[r]) acc[r] = { count: 0, amount: 0 };
      acc[r].count++;
      acc[r].amount += c.amount || 0;
      return acc;
    }, {});

    res.json({ cheques, summary: { count: cheques.length, totalAmount, byReason } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch bounced cheques' });
  }
}

// 6. Collected This Period
export async function getCollectedThisPeriod(req: AuthenticatedRequest, res: Response) {
  try {
    const { startDate, endDate } = req.query;
    const where: any = {
      paymentMethod: 'Cheque',
      status: 'Collected'
    };
    if (startDate || endDate) {
      where.clearedDate = {};
      if (startDate) where.clearedDate.gte = new Date(startDate as string);
      if (endDate) where.clearedDate.lte = new Date(endDate as string);
    }

    const cheques = await prisma.payment.findMany({
      where,
      include: { invoice: { include: { customer: true } } },
      orderBy: { clearedDate: 'desc' }
    });

    const totalAmount = cheques.reduce((s, c) => s + (c.amount || 0), 0);
    const avgDaysToClear = cheques.length > 0
      ? Math.round(cheques.reduce((s, c) => {
          if (!c.receivedDate || !c.clearedDate) return s;
          const diff = new Date(c.clearedDate).getTime() - new Date(c.receivedDate).getTime();
          return s + Math.floor(diff / (1000 * 60 * 60 * 24));
        }, 0) / cheques.length)
      : 0;

    res.json({ cheques, summary: { count: cheques.length, totalAmount, avgDaysToClear } });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch collected cheques' });
  }
}

// 7. Cash vs Cheque Summary
export async function getCashVsChequeSummary(req: AuthenticatedRequest, res: Response) {
  try {
    const { startDate, endDate } = req.query;
    const where: any = {};
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate as string);
      if (endDate) where.createdAt.lte = new Date(endDate as string);
    }
    // Exclude void payments
    where.status = { not: 'Void' };

    const payments = await prisma.payment.findMany({
      where,
      select: { amount: true, paymentMethod: true, status: true, createdAt: true }
    });

    const cashPayments = payments.filter(p => p.paymentMethod === 'Cash');
    const chequePayments = payments.filter(p => p.paymentMethod === 'Cheque');

    const cashTotal = cashPayments.reduce((s, p) => s + (p.amount || 0), 0);
    const chequeTotal = chequePayments.reduce((s, p) => s + (p.amount || 0), 0);
    const grandTotal = cashTotal + chequeTotal;

    // Monthly breakdown
    const monthlyMap: Record<string, { cash: { count: number; amount: number }; cheque: { count: number; amount: number } }> = {};
    payments.forEach(p => {
      const month = new Date(p.createdAt).toISOString().slice(0, 7);
      if (!monthlyMap[month]) monthlyMap[month] = { cash: { count: 0, amount: 0 }, cheque: { count: 0, amount: 0 } };
      const key = p.paymentMethod === 'Cash' ? 'cash' : 'cheque';
      monthlyMap[month][key].count++;
      monthlyMap[month][key].amount += p.amount || 0;
    });

    const monthly = Object.entries(monthlyMap).sort((a, b) => b[0].localeCompare(a[0])).map(([month, data]) => ({ month, ...data }));

    res.json({
      summary: {
        cashCount: cashPayments.length,
        cashTotal,
        chequeCount: chequePayments.length,
        chequeTotal,
        grandTotal,
        chequePercent: grandTotal > 0 ? Math.round((chequeTotal / grandTotal) * 100) : 0
      },
      monthly
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate cash vs cheque summary' });
  }
}

// 8. Cheque Aging
export async function getChequeAging(req: AuthenticatedRequest, res: Response) {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const cheques = await prisma.payment.findMany({
      where: {
        paymentMethod: 'Cheque',
        status: { in: ['Uncollected', 'Deposited'] }
      },
      include: { invoice: { include: { customer: true } } },
      orderBy: { receivedDate: 'asc' }
    });

    const buckets = {
      current: { label: '0-7 days', count: 0, amount: 0, cheques: [] as any[] },
      days8to14: { label: '8-14 days', count: 0, amount: 0, cheques: [] as any[] },
      days15to30: { label: '15-30 days', count: 0, amount: 0, cheques: [] as any[] },
      over30: { label: '30+ days', count: 0, amount: 0, cheques: [] as any[] }
    };

    let oldestDays = 0;

    cheques.forEach(c => {
      const refDate = c.dueDate || c.receivedDate;
      if (!refDate) return;
      const daysSince = Math.floor((today.getTime() - new Date(refDate).getTime()) / (1000 * 60 * 60 * 24));
      if (daysSince > oldestDays) oldestDays = daysSince;

      const entry = { ...c, daysSince };
      if (daysSince <= 7) {
        buckets.current.count++; buckets.current.amount += c.amount || 0; buckets.current.cheques.push(entry);
      } else if (daysSince <= 14) {
        buckets.days8to14.count++; buckets.days8to14.amount += c.amount || 0; buckets.days8to14.cheques.push(entry);
      } else if (daysSince <= 30) {
        buckets.days15to30.count++; buckets.days15to30.amount += c.amount || 0; buckets.days15to30.cheques.push(entry);
      } else {
        buckets.over30.count++; buckets.over30.amount += c.amount || 0; buckets.over30.cheques.push(entry);
      }
    });

    const totalUncollected = cheques.reduce((s, c) => s + (c.amount || 0), 0);

    res.json({
      buckets: Object.values(buckets),
      summary: { totalCheques: cheques.length, totalUncollected, oldestDays }
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate cheque aging report' });
  }
}

// 9. Deposit Bank Breakdown
export async function getDepositBankBreakdown(req: AuthenticatedRequest, res: Response) {
  try {
    const cheques = await prisma.payment.findMany({
      where: { paymentMethod: 'Cheque', status: { not: 'Void' } },
      include: { invoice: { include: { customer: true } } }
    });

    const bankMap: Record<string, {
      totalCheques: number; totalAmount: number;
      collected: { count: number; amount: number };
      deposited: { count: number; amount: number };
      bounced: { count: number; amount: number };
      uncollected: { count: number; amount: number };
    }> = {};

    cheques.forEach(c => {
      const bank = c.depositBank || c.bank || 'Unassigned';
      if (!bankMap[bank]) {
        bankMap[bank] = {
          totalCheques: 0, totalAmount: 0,
          collected: { count: 0, amount: 0 },
          deposited: { count: 0, amount: 0 },
          bounced: { count: 0, amount: 0 },
          uncollected: { count: 0, amount: 0 }
        };
      }
      const b = bankMap[bank];
      b.totalCheques++;
      b.totalAmount += c.amount || 0;

      const statusKey = c.status.toLowerCase() as keyof Pick<typeof b, 'collected' | 'deposited' | 'bounced' | 'uncollected'>;
      if (b[statusKey]) {
        b[statusKey].count++;
        b[statusKey].amount += c.amount || 0;
      }
    });

    const banks = Object.entries(bankMap).map(([bankName, data]) => ({ bankName, ...data }));
    res.json({ banks });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate deposit bank breakdown' });
  }
}

// 10. Bulk Payment Tracker
export async function getBulkPaymentTracker(req: AuthenticatedRequest, res: Response) {
  try {
    const cheques = await prisma.payment.findMany({
      where: { paymentMethod: 'Cheque', bulkPaymentId: { not: null } },
      include: { invoice: { include: { customer: true } } },
      orderBy: { createdAt: 'desc' }
    });

    const batchMap: Record<string, {
      payments: any[];
      customerName: string;
      totalAmount: number;
      chequeCount: number;
      statuses: Record<string, number>;
      receivedDate: Date | null;
    }> = {};

    cheques.forEach(c => {
      const bid = c.bulkPaymentId!;
      if (!batchMap[bid]) {
        batchMap[bid] = {
          payments: [], customerName: c.invoice?.customer?.customerName || 'N/A',
          totalAmount: 0, chequeCount: 0, statuses: {}, receivedDate: c.receivedDate
        };
      }
      const b = batchMap[bid];
      b.payments.push(c);
      b.totalAmount += c.amount || 0;
      b.chequeCount++;
      b.statuses[c.status] = (b.statuses[c.status] || 0) + 1;
    });

    const batches = Object.entries(batchMap).map(([bulkPaymentId, data]) => {
      const allCollected = data.statuses['Collected'] === data.chequeCount;
      const allBounced = data.statuses['Bounced'] === data.chequeCount;
      const mixed = Object.keys(data.statuses).length > 1;
      let batchStatus = 'Pending';
      if (allCollected) batchStatus = 'Fully Cleared';
      else if (allBounced) batchStatus = 'All Bounced';
      else if (mixed) batchStatus = 'Partially Cleared';

      return { bulkPaymentId, ...data, batchStatus };
    });

    res.json({ batches });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch bulk payment tracker' });
  }
}

// 11. Overdue Count (for sidebar badge)
export async function getOverdueCount(req: AuthenticatedRequest, res: Response) {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const count = await prisma.payment.count({
      where: {
        paymentMethod: 'Cheque',
        status: 'Uncollected',
        dueDate: { lt: today }
      }
    });

    res.json({ count });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch overdue count' });
  }
}
