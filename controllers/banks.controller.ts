import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const banks = await prisma.bank.findMany({ orderBy: { bankName: 'asc' } });
    res.json(banks);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch banks' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const bank = await prisma.bank.findUnique({ where: { id } });
    if (!bank) return res.status(404).json({ error: 'Bank not found' });

    const payments = await prisma.payment.findMany({
      where: { bank: bank.bankName },
      include: { invoice: { include: { customer: true } } },
      orderBy: { receivedDate: 'desc' }
    });

    const transactions = payments.map(p => ({
      id: p.id,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      chequeNumber: p.chequeNumber,
      slipNumber: p.slipNumber,
      status: p.status,
      receivedDate: p.receivedDate,
      createdAt: p.createdAt,
      invoiceNumber: p.invoice.invoiceNumber,
      invoice: p.invoice
    }));

    res.json({ ...bank, transactions });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch bank details' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { bankName, branchName, accountNumber } = req.body;
    const bank = await prisma.bank.create({
      data: { bankName, branchName, accountNumber }
    });
    res.status(201).json(bank);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Bank with this name already exists' });
    }
    res.status(500).json({ error: 'Failed to create bank' });
  }
}

export async function getDashboardStats(req: AuthenticatedRequest, res: Response) {
  try {
    const banks = await prisma.bank.findMany({ orderBy: { bankName: 'asc' } });
    const payments = await prisma.payment.findMany({
      include: { invoice: { include: { customer: true } } },
      orderBy: { receivedDate: 'desc' }
    });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const startOfWeek = (() => {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      return new Date(now.getFullYear(), now.getMonth(), diff, 0, 0, 0, 0);
    })();

    const totalDeposits = payments.reduce((s, p) => s + (p.amount || 0), 0);
    const todayDeposits = payments
      .filter(p => {
        const d = p.receivedDate ? new Date(p.receivedDate) : new Date(p.createdAt);
        return d >= startOfToday && d <= endOfToday;
      })
      .reduce((s, p) => s + (p.amount || 0), 0);
    const thisWeekDeposits = payments
      .filter(p => {
        const d = p.receivedDate ? new Date(p.receivedDate) : new Date(p.createdAt);
        return d >= startOfWeek;
      })
      .reduce((s, p) => s + (p.amount || 0), 0);
    const thisMonthDeposits = payments
      .filter(p => {
        const d = p.receivedDate ? new Date(p.receivedDate) : new Date(p.createdAt);
        return d >= startOfMonth && d <= endOfMonth;
      })
      .reduce((s, p) => s + (p.amount || 0), 0);

    const collected = payments.filter(p => p.status === 'Collected').reduce((s, p) => s + (p.amount || 0), 0);
    const uncollected = payments.filter(p => p.status === 'Uncollected' || p.status === 'Deposited').reduce((s, p) => s + (p.amount || 0), 0);
    const bounced = payments.filter(p => p.status === 'Bounced').reduce((s, p) => s + (p.amount || 0), 0);

    const byStatusMap: Record<string, { count: number; total: number }> = {};
    for (const p of payments) {
      const key = p.status || 'Unknown';
      if (!byStatusMap[key]) byStatusMap[key] = { count: 0, total: 0 };
      byStatusMap[key].count += 1;
      byStatusMap[key].total += p.amount || 0;
    }
    const byStatus = Object.entries(byStatusMap).map(([status, data]) => ({ status, ...data }));

    const byMethodMap: Record<string, { count: number; total: number }> = {};
    for (const p of payments) {
      const key = p.paymentMethod || 'Unknown';
      if (!byMethodMap[key]) byMethodMap[key] = { count: 0, total: 0 };
      byMethodMap[key].count += 1;
      byMethodMap[key].total += p.amount || 0;
    }
    const byPaymentMethod = Object.entries(byMethodMap).map(([method, data]) => ({ method, ...data }));

    const monthlyTrend: { month: string; count: number; total: number; collected: number; bounced: number }[] = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthPayments = payments.filter(p => {
        const dt = p.receivedDate ? new Date(p.receivedDate) : new Date(p.createdAt);
        return dt >= start && dt <= end;
      });
      monthlyTrend.push({
        month: start.toLocaleString('default', { month: 'short', year: '2-digit' }),
        count: monthPayments.length,
        total: monthPayments.reduce((s, p) => s + (p.amount || 0), 0),
        collected: monthPayments.filter(p => p.status === 'Collected').reduce((s, p) => s + (p.amount || 0), 0),
        bounced: monthPayments.filter(p => p.status === 'Bounced').reduce((s, p) => s + (p.amount || 0), 0)
      });
    }

    const bankStatsMap: Record<string, { count: number; total: number; collected: number; uncollected: number; bounced: number }> = {};
    for (const p of payments) {
      const key = p.bank || 'Unassigned';
      if (!bankStatsMap[key]) bankStatsMap[key] = { count: 0, total: 0, collected: 0, uncollected: 0, bounced: 0 };
      bankStatsMap[key].count += 1;
      bankStatsMap[key].total += p.amount || 0;
      if (p.status === 'Collected') bankStatsMap[key].collected += p.amount || 0;
      else if (p.status === 'Bounced') bankStatsMap[key].bounced += p.amount || 0;
      else bankStatsMap[key].uncollected += p.amount || 0;
    }
    const bankStats = Object.entries(bankStatsMap)
      .map(([bank, data]) => ({ bank, ...data }))
      .sort((a, b) => b.total - a.total);

    const recentTransactions = payments.slice(0, 10).map(p => ({
      id: p.id,
      amount: p.amount,
      paymentMethod: p.paymentMethod,
      chequeNumber: p.chequeNumber,
      slipNumber: p.slipNumber,
      status: p.status,
      receivedDate: p.receivedDate,
      createdAt: p.createdAt,
      bank: p.bank,
      invoiceNumber: p.invoice?.invoiceNumber,
      customerName: p.invoice?.customer?.customerName
    }));

    const pendingCheques = payments
      .filter(p => (p.status === 'Uncollected' || p.status === 'Deposited') && p.paymentMethod === 'Cheque')
      .sort((a, b) => {
        const aDate = a.dueDate ? new Date(a.dueDate).getTime() : 0;
        const bDate = b.dueDate ? new Date(b.dueDate).getTime() : 0;
        return aDate - bDate;
      })
      .slice(0, 10)
      .map(p => ({
        id: p.id,
        amount: p.amount,
        bank: p.bank,
        chequeNumber: p.chequeNumber,
        dueDate: p.dueDate,
        status: p.status,
        customerName: p.invoice?.customer?.customerName,
        invoiceNumber: p.invoice?.invoiceNumber
      }));

    res.json({
      totalBanks: banks.length,
      totalTransactions: payments.length,
      totalDeposits,
      todayDeposits,
      thisWeekDeposits,
      thisMonthDeposits,
      collected,
      uncollected,
      bounced,
      byStatus,
      byPaymentMethod,
      monthlyTrend,
      bankStats,
      recentTransactions,
      pendingCheques
    });
  } catch (err: any) {
    console.error('Bank dashboard stats error:', err);
    res.status(500).json({ error: err.message || 'Failed to fetch bank dashboard stats' });
  }
}

export async function getBankLedger(req: any, res: any) {
  try {
    const id = parseInt(req.params.id);
    const bank = await prisma.bank.findUnique({ where: { id } });
    if (!bank) return res.status(404).json({ error: 'Bank not found' });
    const entries = await prisma.bankLedger.findMany({
      where: { bankId: id },
      orderBy: { date: 'desc' },
      take: 500
    });
    res.json({ bank, entries });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}
