import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';
import { processPayment, processBulkPayment, depositCheque, clearCheque, bounceCheque, voidPayment, voidBulkPayment, updatePayment, reactivatePayment, applyCreditToInvoice } from '../services/payment.service';
import { notifyPaymentCleared } from '../services/notification.service';

export async function getVoidPreview(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { invoice: true }
    });
    if (!payment) return res.status(404).json({ error: 'Payment not found' });

    const related: any[] = [];

    if ((payment.overpayment || 0) > 0) {
      const creditPayments = await prisma.payment.findMany({
        where: { creditSourcePaymentId: id, status: 'Collected' },
        include: { invoice: true }
      });
      for (const cp of creditPayments) {
        related.push({
          id: cp.id,
          amount: cp.amount,
          method: cp.paymentMethod,
          status: cp.status,
          invoiceNumber: cp.invoice.invoiceNumber,
          reason: 'Credit applied from overpayment — will be auto-voided'
        });
      }
    }

    res.json({
      payment: {
        id: payment.id,
        amount: payment.amount,
        overpayment: payment.overpayment || 0,
        method: payment.paymentMethod,
        status: payment.status,
        invoiceNumber: payment.invoice.invoiceNumber
      },
      relatedPayments: related
    });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch void preview' });
  }
}

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const invoiceId = req.query.invoiceId as string | undefined;
    const bulkPaymentId = req.query.bulkPaymentId as string | undefined;
    const where: any = {};
    if (invoiceId) where.invoiceId = parseInt(invoiceId);
    if (bulkPaymentId) where.bulkPaymentId = bulkPaymentId;
    const payments = await prisma.payment.findMany({
      where,
      include: { invoice: { include: { customer: true } } },
      orderBy: { id: 'desc' }
    });
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch payments' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) return res.status(404).json({ error: 'Payment not found' });
    res.json(payment);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch payment' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const invoiceId = parseInt(req.params.invoiceId as string);
    const newPayment = await processPayment(invoiceId, req.body);
    res.status(201).json(newPayment);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to create payment' });
  }
}

export async function bulkCreate(req: AuthenticatedRequest, res: Response) {
  try {
    const customerId = parseInt(req.params.customerId as string);
    const result = await processBulkPayment(customerId, req.body);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to process bulk payment' });
  }
}

export async function deposit(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { depositBank, depositDate } = req.body;
    if (!depositBank) return res.status(400).json({ error: 'Deposit bank is required' });
    if (!depositDate) return res.status(400).json({ error: 'Deposit date is required' });
    await depositCheque(id, depositBank, depositDate);
    res.json({ message: 'Cheque deposited successfully' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to deposit cheque' });
  }
}

export async function clear(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { clearedDate } = req.body;
    await clearCheque(id, clearedDate);
    notifyPaymentCleared(id).catch(err => console.error('Failed to send payment notification:', err));
    res.json({ message: 'Cheque cleared' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to clear cheque' });
  }
}

export async function bounce(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { reason } = req.body;
    await bounceCheque(id, reason);
    res.json({ message: 'Cheque bounced' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to bounce cheque' });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const updated = await updatePayment(id, req.body);
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to update payment' });
  }
}

export async function reactivate(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    await reactivatePayment(id);
    res.json({ message: 'Payment reactivated' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to reactivate payment' });
  }
}

export async function voidPaymentController(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { reason } = req.body;
    await voidPayment(id, reason);
    res.json({ message: 'Payment voided' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to void payment' });
  }
}

export async function voidBulkPaymentController(req: AuthenticatedRequest, res: Response) {
  try {
    const { bulkPaymentId } = req.params;
    const { reason } = req.body;
    const result = await voidBulkPayment(bulkPaymentId, reason);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to void bulk payment' });
  }
}

export async function applyCredit(req: AuthenticatedRequest, res: Response) {
  try {
    const invoiceId = parseInt(req.params.invoiceId as string);
    const { amount } = req.body;
    if (!amount || parseFloat(amount) <= 0) {
      return res.status(400).json({ error: 'Amount must be greater than zero' });
    }
    const result = await applyCreditToInvoice(invoiceId, parseFloat(amount));
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to apply credit' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    await voidPayment(id, 'Hard delete via remove endpoint');
    res.json({ message: 'Payment deleted' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to void payment' });
  }
}
