import { randomUUID } from 'crypto';
import prisma from '../config/database';

async function findBankByName(tx: any, bankName: string) {
  if (!bankName) return null;
  return tx.bank.findFirst({ where: { bankName: { equals: bankName } } });
}

function validatePaymentInput(data: any, invoice: any) {
  const errors: string[] = [];

  if (!data.amount || parseFloat(data.amount) <= 0) {
    errors.push('Payment amount must be greater than zero');
  }

  const payAmount = parseFloat(data.amount);
  const amountDecimals = (data.amount.toString().split('.')[1] || '').length;
  if (amountDecimals > 2) {
    errors.push('Amount cannot have more than 2 decimal places');
  }

  if (invoice.status === 'Void' || invoice.status === 'Paid') {
    errors.push(`Cannot register payment against ${invoice.status} invoice`);
  }

  if (!data.bank?.trim()) {
    errors.push('Deposit bank is required for all payments');
  }

  if (data.receivedDate) {
    const todayStr = new Date().toISOString().split('T')[0];
    if (data.receivedDate > todayStr) {
      errors.push('Received date cannot be in the future');
    }
  }

  if (data.paymentMethod === 'Cheque') {
    if (!data.chequeNumber?.trim()) {
      errors.push('Cheque number is required for cheque payments');
    }
    if (data.dueDate) {
      const dueDate = new Date(data.dueDate);
      // Maturity date restriction removed as per request
    } else {
      errors.push('Maturity date is required for cheque payments');
    }
  }

  if (errors.length > 0) throw new Error(errors.join('; '));
}

export async function processPayment(invoiceId: number, data: any) {
  const payAmount = parseFloat(data.amount);
  if (!payAmount || payAmount <= 0) throw new Error('Payment amount must be greater than zero');

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { customer: true } });
    if (!invoice) throw new Error('Invoice not found');
    validatePaymentInput(data, invoice);

    const status = data.paymentMethod === 'Cheque' ? 'Uncollected' : 'Collected';
    const overpayment = Math.max(0, payAmount - invoice.remainingPayment);

    const newPayment = await tx.payment.create({
      data: {
        invoiceId,
        amount: payAmount,
        paymentMethod: data.paymentMethod,
        bank: data.bank || null,
        chequeNumber: data.chequeNumber || null,
        slipNumber: data.slipNumber || null,
        photo: data.photo || null,
        status,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        receivedDate: data.receivedDate ? new Date(data.receivedDate) : new Date(),
        overpayment
      }
    });

    let updatedRemaining = invoice.remainingPayment;
    let updatedTotalPayed = invoice.totalPayed;
    let updatedUncollected = invoice.uncollectedPayment;
    let customerUpdateData: any = {};

    if (data.paymentMethod === 'Cash') {
      updatedRemaining = Math.max(0, invoice.remainingPayment - payAmount);
      updatedTotalPayed = invoice.totalPayed + payAmount;
      customerUpdateData = {
        balance: { decrement: payAmount },
        totalCashPayed: { increment: payAmount },
        totalPayed: { increment: payAmount },
        ...(overpayment > 0 ? { extraPayed: { increment: overpayment } } : {})
      };
    } else {
      updatedUncollected = invoice.uncollectedPayment + payAmount;
      customerUpdateData = { uncollectedCheque: { increment: payAmount } };
      if (overpayment > 0) {
        customerUpdateData.extraPayed = { increment: overpayment };
      }
    }

    const invoiceStatus = updatedRemaining <= 0 ? 'Paid' : 'Active';
    await tx.invoice.update({
      where: { id: invoiceId },
      data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, uncollectedPayment: updatedUncollected, status: invoiceStatus }
    });
    await tx.customer.update({ where: { id: invoice.customerId }, data: customerUpdateData });

    if (data.paymentMethod === 'Cash') {
      await tx.customerLedger.create({
        data: {
          customerId: invoice.customerId,
          type: 'payment',
          description: `Cash payment received for invoice #${invoice.invoiceNumber}`,
          credit: payAmount - overpayment,
          debit: 0,
          invoiceId: invoice.id,
          paymentId: newPayment.id
        }
      });
      if (overpayment > 0) {
        await tx.customerLedger.create({
          data: {
            customerId: invoice.customerId,
            type: 'overpayment',
            description: `Overpayment credit for invoice #${invoice.invoiceNumber}`,
            credit: overpayment,
            debit: 0,
            invoiceId: invoice.id,
            paymentId: newPayment.id
          }
        });
      }
      await tx.reminder.updateMany({
        where: { customerId: invoice.customerId, isResolved: false },
        data: { isResolved: true, resolvedAt: new Date() }
      });

      if (data.bank) {
        const bankRecord = await findBankByName(tx, data.bank);
        if (bankRecord) {
          await tx.bank.update({ where: { id: bankRecord.id }, data: { balance: { increment: payAmount } } });
          await tx.bankLedger.create({
            data: {
              bankId: bankRecord.id,
              type: 'cash_received',
              description: `Cash payment received — Invoice #${invoice.invoiceNumber} (${invoice.customer?.customerName || ''})`,
              credit: payAmount,
              debit: 0,
              paymentId: newPayment.id,
              invoiceId: invoice.id
            }
          });
        }
      }
    } else if (data.paymentMethod === 'Cheque' && overpayment > 0) {
      await tx.customerLedger.create({
        data: {
          customerId: invoice.customerId,
          type: 'cheque_overpayment',
          description: `Cheque overpayment for invoice #${invoice.invoiceNumber}`,
          credit: overpayment,
          debit: 0,
          invoiceId: invoice.id,
          paymentId: newPayment.id
        }
      });
    }

    return newPayment;
  });
}

function validateBulkPaymentInput(data: any) {
  const errors: string[] = [];

  if (!data.amount || parseFloat(data.amount) <= 0) {
    errors.push('Payment amount must be greater than zero');
  }

  const amountDecimals = (data.amount.toString().split('.')[1] || '').length;
  if (amountDecimals > 2) {
    errors.push('Amount cannot have more than 2 decimal places');
  }

  if (!data.bank?.trim()) {
    errors.push('Deposit bank is required for all payments');
  }

  if (data.receivedDate) {
    const recDate = new Date(data.receivedDate);
    if (recDate > new Date()) {
      errors.push('Received date cannot be in the future');
    }
  }

  if (data.paymentMethod === 'Cheque') {
    if (!data.chequeNumber?.trim()) {
      errors.push('Cheque number is required for cheque payments');
    }
    if (data.dueDate) {
      const dueDate = new Date(data.dueDate);
      // Maturity date restriction removed as per request
    } else {
      errors.push('Maturity date is required for cheque payments');
    }
  }

  if (data.customAllocations && Array.isArray(data.customAllocations)) {
    for (const alloc of data.customAllocations) {
      if (!alloc.invoiceId || !alloc.amount || parseFloat(alloc.amount) <= 0) {
        errors.push('Each custom allocation must have a valid invoiceId and amount');
        break;
      }
    }
  }

  if (errors.length > 0) throw new Error(errors.join('; '));
}

export async function processBulkPayment(customerId: number, data: any) {
  let payAmountLeft = parseFloat(data.amount);
  if (!payAmountLeft || payAmountLeft <= 0) throw new Error('Payment amount must be greater than zero');

  const bulkPaymentId = randomUUID();

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({ where: { id: customerId } });
    if (!customer) throw new Error('Customer not found');
    validateBulkPaymentInput(data);

    const unpaidInvoices = await tx.invoice.findMany({
      where: { customerId, remainingPayment: { gt: 0 }, status: { not: 'Void' } },
      orderBy: { paymentDate: 'asc' }
    });

    if (unpaidInvoices.length === 0) {
      let custUpdateData: any = {};
      if (data.paymentMethod === 'Cash') {
        custUpdateData = { extraPayed: { increment: payAmountLeft }, totalPayed: { increment: payAmountLeft }, balance: { decrement: payAmountLeft } };
      } else {
        custUpdateData = { uncollectedCheque: { increment: payAmountLeft } };
      }
      await tx.customer.update({ where: { id: customerId }, data: custUpdateData });
      return { message: 'No outstanding invoices found. Full amount recorded as credit.', paymentsCreated: [], extraPayed: payAmountLeft, bulkPaymentId };
    }

    const paymentsCreated: any[] = [];
    const status = data.paymentMethod === 'Cheque' ? 'Uncollected' : 'Collected';

    const invoicesToProcess = (data.customAllocations && Array.isArray(data.customAllocations) && data.customAllocations.length > 0)
      ? data.customAllocations.map((alloc: any) => {
          const invoice = unpaidInvoices.find(i => i.id === parseInt(alloc.invoiceId));
          return invoice ? { invoice, allocatedAmt: parseFloat(alloc.amount) } : null;
        }).filter(Boolean)
      : unpaidInvoices.map(invoice => ({ invoice, allocatedAmt: Math.min(payAmountLeft, invoice.remainingPayment) }));

    for (const item of invoicesToProcess) {
      if (payAmountLeft <= 0) break;
      const { invoice, allocatedAmt } = item;
      if (!allocatedAmt || allocatedAmt <= 0) continue;

      const allocatedForPayment = Math.min(allocatedAmt, payAmountLeft);
      const itemOverpayment = data.paymentMethod === 'Cash' ? Math.max(0, allocatedForPayment - invoice.remainingPayment) : 0;

      const newPayment = await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: allocatedForPayment,
          paymentMethod: data.paymentMethod,
          bank: data.bank || null,
          chequeNumber: data.chequeNumber || null,
          slipNumber: data.slipNumber || null,
          photo: data.photo || null,
          status,
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          receivedDate: data.receivedDate ? new Date(data.receivedDate) : new Date(),
          bulkPaymentId,
          overpayment: itemOverpayment
        }
      });
      paymentsCreated.push(newPayment);

      const actualAmount = newPayment.amount;
      let updatedRemaining = invoice.remainingPayment;
      let updatedTotalPayed = invoice.totalPayed;
      let updatedUncollected = invoice.uncollectedPayment;
      let customerUpdateData: any = {};

      if (data.paymentMethod === 'Cash') {
        updatedRemaining = Math.max(0, invoice.remainingPayment - actualAmount);
        updatedTotalPayed = invoice.totalPayed + actualAmount;
        customerUpdateData = {
          balance: { decrement: actualAmount },
          totalCashPayed: { increment: actualAmount },
          totalPayed: { increment: actualAmount },
          ...(itemOverpayment > 0 ? { extraPayed: { increment: itemOverpayment } } : {})
        };
      } else {
        updatedUncollected = invoice.uncollectedPayment + actualAmount;
        customerUpdateData = { uncollectedCheque: { increment: actualAmount } };
      }

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, uncollectedPayment: updatedUncollected, status: updatedRemaining <= 0 ? 'Paid' : 'Active' }
      });
      await tx.customer.update({ where: { id: customerId }, data: customerUpdateData });
      payAmountLeft -= actualAmount;
    }

    let extraPayed = 0;
    if (payAmountLeft > 0) {
      extraPayed = payAmountLeft;
      let customerLeftoverData: any = {};
      if (data.paymentMethod === 'Cash') {
        customerLeftoverData = { extraPayed: { increment: payAmountLeft }, totalPayed: { increment: payAmountLeft }, balance: { decrement: payAmountLeft } };
      } else {
        customerLeftoverData = { uncollectedCheque: { increment: payAmountLeft } };
      }
      await tx.customer.update({ where: { id: customerId }, data: customerLeftoverData });

      // Create a dedicated surplus payment record so voidBulkPayment can reverse extraPayed.
      // amount === overpayment → actualPaymentAmount = 0, so the reference invoice is never touched on void.
      const refInvoiceId = paymentsCreated.length > 0
        ? paymentsCreated[paymentsCreated.length - 1].invoiceId
        : unpaidInvoices[0].id;
      await tx.payment.create({
        data: {
          invoiceId: refInvoiceId,
          amount: payAmountLeft,
          overpayment: payAmountLeft,
          paymentMethod: data.paymentMethod,
          bank: data.bank || null,
          chequeNumber: data.chequeNumber || null,
          status,
          dueDate: data.dueDate ? new Date(data.dueDate) : null,
          receivedDate: data.receivedDate ? new Date(data.receivedDate) : new Date(),
          bulkPaymentId
        }
      });
    }

    if (data.paymentMethod === 'Cash' && paymentsCreated.length > 0) {
      await tx.reminder.updateMany({
        where: { customerId, isResolved: false },
        data: { isResolved: true, resolvedAt: new Date() }
      });
    }

    return { message: `Successfully processed bulk payment.`, paymentsCreated, extraPayed, bulkPaymentId };
  });
}

export async function depositCheque(paymentId: number, depositBank: string, depositDate: string) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) throw new Error('Payment transaction not found');
    if (payment.paymentMethod !== 'Cheque') throw new Error('Only cheque payments can be deposited');
    if (payment.status !== 'Uncollected') throw new Error(`Payment is already marked as ${payment.status}`);
    if (payment.dueDate) {
      const today = new Date().toISOString().split('T')[0];
      const maturity = new Date(payment.dueDate).toISOString().split('T')[0];
      if (today < maturity) throw new Error(`Cheque cannot be deposited before its maturity date (${maturity})`);
    }

    await tx.payment.update({
      where: { id: paymentId },
      data: { status: 'Deposited', depositBank, depositDate: new Date(depositDate) }
    });
  });
}

export async function clearCheque(paymentId: number, clearedDate?: string) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) throw new Error('Payment transaction not found');
    if (payment.paymentMethod !== 'Cheque') throw new Error('Only cheque payments can be cleared');
    if (payment.status !== 'Deposited') throw new Error('Cheque must be deposited before clearing');
    if (payment.dueDate) {
      const today = new Date().toISOString().split('T')[0];
      const maturity = new Date(payment.dueDate).toISOString().split('T')[0];
      if (today < maturity) throw new Error(`Cheque cannot be cleared before its maturity date (${maturity})`);
    }

    const payAmount = payment.amount;
    const invoice = payment.invoice;
    const customer = invoice.customer;
    const clearTime = clearedDate ? new Date(clearedDate) : new Date();

    await tx.payment.update({
      where: { id: paymentId },
      data: { status: 'Collected', clearedDate: clearTime, receivedDate: clearTime }
    });

    const updatedRemaining = Math.max(0, invoice.remainingPayment - payAmount);
    const updatedTotalPayed = invoice.totalPayed + payAmount;
    const updatedUncollected = Math.max(0, invoice.uncollectedPayment - payAmount);
    const invoiceStatus = updatedRemaining <= 0 ? 'Paid' : 'Active';

    const invoiceUpdateData: any = { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, uncollectedPayment: updatedUncollected, status: invoiceStatus };
    if (invoiceStatus === 'Paid') invoiceUpdateData.paymentDate = clearTime;
    await tx.invoice.update({ where: { id: invoice.id }, data: invoiceUpdateData });

    const custUpdateData: any = { uncollectedCheque: { decrement: payAmount }, balance: { decrement: payAmount }, totalPayed: { increment: payAmount } };
    if (invoice.salesType === 'Credit') {
      custUpdateData.totalCreditPayed = { increment: payAmount };
      custUpdateData.totalCredit = { decrement: payAmount };
    } else {
      custUpdateData.totalCashPayed = { increment: payAmount };
    }
    await tx.customer.update({ where: { id: customer.id }, data: custUpdateData });

    await tx.customerLedger.create({
      data: {
        customerId: customer.id,
        type: 'cheque_cleared',
        description: `Cheque #${payment.chequeNumber || 'N/A'} cleared for invoice #${invoice.invoiceNumber}`,
        credit: payAmount,
        debit: 0,
        invoiceId: invoice.id,
        paymentId: paymentId
      }
    });

    // Bank update — cheque confirmed cleared by bank
    if (payment.depositBank) {
      const bankRecord = await findBankByName(tx, payment.depositBank);
      if (bankRecord) {
        await tx.bank.update({ where: { id: bankRecord.id }, data: { balance: { increment: payAmount } } });
        await tx.bankLedger.create({
          data: {
            bankId: bankRecord.id,
            type: 'cheque_cleared',
            description: `Cheque #${payment.chequeNumber || 'N/A'} cleared — Invoice #${invoice.invoiceNumber}`,
            credit: payAmount,
            debit: 0,
            paymentId: paymentId,
            invoiceId: invoice.id
          }
        });
      }
    }
  });
}

export async function bounceCheque(paymentId: number, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) throw new Error('Payment transaction not found');
    if (payment.paymentMethod !== 'Cheque') throw new Error('Only cheque payments can bounce');
    if (payment.status !== 'Uncollected' && payment.status !== 'Deposited') {
      throw new Error(`Payment cannot be bounced from ${payment.status} status`);
    }
    if (payment.dueDate) {
      const today = new Date().toISOString().split('T')[0];
      const maturity = new Date(payment.dueDate).toISOString().split('T')[0];
      if (today < maturity) throw new Error(`Cheque cannot be bounced before its maturity date (${maturity})`);
    }

    const payAmount = payment.amount;
    const invoice = payment.invoice;
    const customer = invoice.customer;

    await tx.payment.update({
      where: { id: paymentId },
      data: { status: 'Bounced', bounceReason: reason || null, bouncedDate: new Date() }
    });
    await tx.invoice.update({
      where: { id: invoice.id },
      data: { uncollectedPayment: Math.max(0, invoice.uncollectedPayment - payAmount) }
    });
    await tx.customer.update({
      where: { id: customer.id },
      data: { uncollectedCheque: { decrement: payAmount }, bouncedCheques: { increment: payAmount } }
    });

    const reasonText = reason ? ` Reason: ${reason}.` : '';
    await tx.reminder.create({
      data: {
        customerId: customer.id,
        message: `Reminder: Cheque #${payment.chequeNumber || 'N/A'} for $${payAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} bounced.${reasonText} Enforce cash or certified payment methods.`
      }
    });
  });
}

export async function voidPayment(paymentId: number, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) throw new Error('Payment transaction not found');
    if (payment.status === 'Void') throw new Error('Payment is already voided');

    const payAmount = payment.amount;
    const invoice = payment.invoice;
    const customer = invoice.customer;

    await tx.payment.update({ where: { id: paymentId }, data: { status: 'Void', voidReason: reason || null } });

    if (payment.status === 'Collected') {
      const overpayment = payment.overpayment || 0;
      const actualPaymentAmount = payAmount - overpayment;

      const updatedRemaining = invoice.remainingPayment + actualPaymentAmount;
      const updatedTotalPayed = Math.max(0, invoice.totalPayed - payAmount);
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, status: updatedRemaining <= 0 ? 'Paid' : 'Active' }
      });

      const custUpdateData: any = { balance: { increment: payAmount }, totalPayed: { decrement: payAmount } };
      if (payment.paymentMethod === 'Credit') {
        custUpdateData.extraPayed = { increment: payAmount };
      } else if (invoice.salesType === 'Credit') {
        custUpdateData.totalCreditPayed = { decrement: payAmount };
        custUpdateData.totalCredit = { increment: actualPaymentAmount };
      } else {
        custUpdateData.totalCashPayed = { decrement: payAmount };
      }

      if (overpayment > 0) {
        const linkedCredits = await tx.payment.findMany({
          where: { creditSourcePaymentId: paymentId, status: 'Collected' }
        });
        const appliedCredit = linkedCredits.reduce((sum: number, cp: any) => sum + cp.amount, 0);
        const unappliedCredit = Math.max(0, overpayment - appliedCredit);
        if (unappliedCredit > 0) {
          custUpdateData.extraPayed = { decrement: unappliedCredit };
        }
      }

      await tx.customer.update({ where: { id: customer.id }, data: custUpdateData });

      await tx.customerLedger.create({
        data: {
          customerId: customer.id,
          type: 'payment_void',
          description: `Payment voided for invoice #${invoice.invoiceNumber}${reason ? ` — ${reason}` : ''}`,
          debit: actualPaymentAmount,
          credit: 0,
          invoiceId: invoice.id,
          paymentId: paymentId
        }
      });

      if (overpayment > 0) {
        await tx.customerLedger.create({
          data: {
            customerId: customer.id,
            type: 'overpayment_void',
            description: `Overpayment voided for invoice #${invoice.invoiceNumber}`,
            debit: overpayment,
            credit: 0,
            invoiceId: invoice.id,
            paymentId: paymentId
          }
        });
      }

      const voidBankName = payment.paymentMethod === 'Cash' ? payment.bank : payment.depositBank;
      if (voidBankName) {
        const bankRecord = await findBankByName(tx, voidBankName);
        if (bankRecord) {
          await tx.bank.update({ where: { id: bankRecord.id }, data: { balance: { decrement: payAmount } } });
          await tx.bankLedger.create({
            data: {
              bankId: bankRecord.id,
              type: 'payment_voided',
              description: `Payment voided — Invoice #${invoice.invoiceNumber}`,
              debit: payAmount,
              credit: 0,
              paymentId: paymentId,
              invoiceId: invoice.id
            }
          });
        }
      }

      const linkedCredits = await tx.payment.findMany({
        where: { creditSourcePaymentId: paymentId, status: 'Collected' },
        include: { invoice: true }
      });

      for (const cp of linkedCredits) {
        const cpInvoice = cp.invoice;
        const cpAmount = cp.amount;
        await tx.payment.update({ where: { id: cp.id }, data: { status: 'Void', voidReason: `Auto-voided: source overpayment on invoice #${invoice.invoiceNumber} was voided` } });
        const cpUpdatedRemaining = cpInvoice.remainingPayment + cpAmount;
        const cpUpdatedTotalPayed = Math.max(0, cpInvoice.totalPayed - cpAmount);
        await tx.invoice.update({
          where: { id: cpInvoice.id },
          data: { remainingPayment: cpUpdatedRemaining, totalPayed: cpUpdatedTotalPayed, status: cpUpdatedRemaining <= 0 ? 'Paid' : 'Active' }
        });

        await tx.customer.update({
          where: { id: customer.id },
          data: { balance: { increment: cpAmount }, totalPayed: { decrement: cpAmount } }
        });

        await tx.customerLedger.create({
          data: {
            customerId: customer.id,
            type: 'credit_void',
            description: `Credit on invoice #${cpInvoice.invoiceNumber} auto-voided — source overpayment voided`,
            debit: cpAmount,
            credit: 0,
            invoiceId: cpInvoice.id,
            paymentId: cp.id
          }
        });
      }
    } else if (payment.status === 'Uncollected' || payment.status === 'Deposited') {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { uncollectedPayment: Math.max(0, invoice.uncollectedPayment - payAmount) }
      });
      await tx.customer.update({ where: { id: customer.id }, data: { uncollectedCheque: { decrement: payAmount } } });

    } else if (payment.status === 'Bounced') {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { uncollectedPayment: { increment: payAmount } }
      });
      await tx.customer.update({
        where: { id: customer.id },
        data: { bouncedCheques: { decrement: payAmount }, uncollectedCheque: { increment: payAmount } }
      });
    }
  });
}

export async function voidBulkPayment(bulkPaymentId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    const payments = await tx.payment.findMany({
      where: { bulkPaymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payments.length) throw new Error('No payments found for this bulk payment group');

    for (const payment of payments) {
      if (payment.status === 'Void') continue;

      const payAmount = payment.amount;
      const invoice = payment.invoice;
      const customer = invoice.customer;

      await tx.payment.update({ where: { id: payment.id }, data: { status: 'Void', voidReason: reason || null } });

      if (payment.status === 'Collected') {
        const overpayment = payment.overpayment || 0;
        const actualPaymentAmount = payAmount - overpayment;

        // actualPaymentAmount === 0 means this is a surplus/leftover record — the reference invoice must not be touched
        if (actualPaymentAmount > 0) {
          const updatedRemaining = invoice.remainingPayment + actualPaymentAmount;
          const updatedTotalPayed = Math.max(0, invoice.totalPayed - payAmount);
          await tx.invoice.update({
            where: { id: invoice.id },
            data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, status: updatedRemaining <= 0 ? 'Paid' : 'Active' }
          });
        }

        const custUpdateData: any = { balance: { increment: payAmount }, totalPayed: { decrement: payAmount } };
        if (actualPaymentAmount > 0) {
          if (invoice.salesType === 'Credit') {
            custUpdateData.totalCreditPayed = { decrement: payAmount };
            custUpdateData.totalCredit = { increment: actualPaymentAmount };
          } else {
            custUpdateData.totalCashPayed = { decrement: payAmount };
          }
        }

        const linkedCredits = await tx.payment.findMany({
          where: { creditSourcePaymentId: payment.id, status: 'Collected' },
          include: { invoice: true }
        });

        if (overpayment > 0) {
          const appliedCredit = linkedCredits.reduce((sum: number, cp: any) => sum + cp.amount, 0);
          const unappliedCredit = Math.max(0, overpayment - appliedCredit);
          if (unappliedCredit > 0) {
            custUpdateData.extraPayed = { decrement: unappliedCredit };
          }
        }

        await tx.customer.update({ where: { id: customer.id }, data: custUpdateData });

        for (const cp of linkedCredits) {
          const cpInvoice = cp.invoice;
          const cpAmount = cp.amount;
          await tx.payment.update({ where: { id: cp.id }, data: { status: 'Void', voidReason: `Auto-voided: source overpayment in bulk group ${bulkPaymentId} was voided` } });
          const cpUpdatedRemaining = cpInvoice.remainingPayment + cpAmount;
          const cpUpdatedTotalPayed = Math.max(0, cpInvoice.totalPayed - cpAmount);
          await tx.invoice.update({
            where: { id: cpInvoice.id },
            data: { remainingPayment: cpUpdatedRemaining, totalPayed: cpUpdatedTotalPayed, status: cpUpdatedRemaining <= 0 ? 'Paid' : 'Active' }
          });
          await tx.customer.update({
            where: { id: customer.id },
            data: { balance: { increment: cpAmount }, totalPayed: { decrement: cpAmount } }
          });
        }
      } else if (payment.status === 'Uncollected' || payment.status === 'Deposited') {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { uncollectedPayment: Math.max(0, invoice.uncollectedPayment - payAmount) }
        });
        await tx.customer.update({ where: { id: customer.id }, data: { uncollectedCheque: { decrement: payAmount } } });
      } else if (payment.status === 'Bounced') {
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { uncollectedPayment: { increment: payAmount } }
        });
        await tx.customer.update({
          where: { id: customer.id },
          data: { bouncedCheques: { decrement: payAmount }, uncollectedCheque: { increment: payAmount } }
        });
      }
    }
    return { message: `Voided ${payments.filter(p => p.status !== 'Void').length} payments in bulk group.`, voidedCount: payments.filter(p => p.status !== 'Void').length };
  });
}

export async function applyCreditToInvoice(invoiceId: number, amount: number) {
  if (!amount || amount <= 0) throw new Error('Amount must be greater than zero');

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { customer: true } });
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.status === 'Void' || invoice.status === 'Paid') {
      throw new Error(`Cannot apply credit to a ${invoice.status} invoice`);
    }

    const customer = invoice.customer;
    const availableCredit = customer.extraPayed || 0;

    if (availableCredit <= 0) throw new Error('Customer has no available credit balance');
    if (amount > availableCredit) {
      throw new Error(`Amount exceeds available customer credit of ${availableCredit.toFixed(2)}`);
    }

    const applyAmount = Math.min(amount, invoice.remainingPayment);
    if (applyAmount <= 0) throw new Error('Invoice has no remaining balance to apply credit to');

    // Find the oldest overpayment payment that still has sufficient unapplied credit
    const overpaymentPayments = await tx.payment.findMany({
      where: { invoice: { customerId: customer.id }, overpayment: { gt: 0 }, status: 'Collected' },
      orderBy: { createdAt: 'asc' }
    });
    let sourcePayment = null;
    for (const op of overpaymentPayments) {
      const appliedCredits = await tx.payment.findMany({
        where: { creditSourcePaymentId: op.id, status: 'Collected' }
      });
      const appliedTotal = appliedCredits.reduce((sum: number, cp: any) => sum + cp.amount, 0);
      if ((op.overpayment || 0) - appliedTotal >= applyAmount) {
        sourcePayment = op;
        break;
      }
    }

    const newCreditPayment = await tx.payment.create({
      data: {
        invoiceId,
        amount: applyAmount,
        paymentMethod: 'Credit',
        status: 'Collected',
        bank: 'Customer Credit',
        receivedDate: new Date(),
        creditSourcePaymentId: sourcePayment?.id ?? null
      }
    });

    const updatedRemaining = Math.max(0, invoice.remainingPayment - applyAmount);
    const updatedTotalPayed = invoice.totalPayed + applyAmount;
    const invoiceStatus = updatedRemaining <= 0 ? 'Paid' : 'Active';

    await tx.invoice.update({
      where: { id: invoiceId },
      data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, status: invoiceStatus }
    });

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        extraPayed: { decrement: applyAmount },
        balance: { decrement: applyAmount },
        totalPayed: { increment: applyAmount }
      }
    });

    await tx.customerLedger.create({
      data: {
        customerId: customer.id,
        type: 'credit_applied',
        description: `Credit applied to invoice #${invoice.invoiceNumber}`,
        credit: applyAmount,
        debit: 0,
        invoiceId: invoice.id,
        paymentId: newCreditPayment.id
      }
    });
    await tx.customerLedger.create({
      data: {
        customerId: customer.id,
        type: 'extra_payment_used',
        description: `Extra payment balance reduced — applied to invoice #${invoice.invoiceNumber}`,
        debit: applyAmount,
        credit: 0,
        invoiceId: invoice.id,
        paymentId: newCreditPayment.id
      }
    });

    return { applied: applyAmount, invoiceStatus, remainingCredit: availableCredit - applyAmount };
  });
}

export async function updatePayment(paymentId: number, data: any) {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new Error('Payment not found');

  if (data.amount !== undefined && payment.status !== 'Void') {
    throw new Error('Cannot change payment amount. Void and recreate the payment instead.');
  }
  if (data.paymentMethod !== undefined && payment.status !== 'Void') {
    throw new Error('Cannot change payment method. Void and recreate the payment instead.');
  }

  const updateFields: any = {};
  if (data.bank !== undefined) updateFields.bank = data.bank;
  if (data.chequeNumber !== undefined) {
    if (payment.paymentMethod !== 'Cheque') throw new Error('Cheque number can only be set for cheque payments');
    if (payment.status !== 'Uncollected' && payment.status !== 'Void') throw new Error('Cheque number can only be changed while payment is Uncollected or Void');
    updateFields.chequeNumber = data.chequeNumber;
  }
  if (data.slipNumber !== undefined) updateFields.slipNumber = data.slipNumber;
  if (data.photo !== undefined) updateFields.photo = data.photo;
  if (data.dueDate !== undefined) {
    if (payment.paymentMethod !== 'Cheque') throw new Error('Due date can only be set for cheque payments');
    if (payment.status !== 'Uncollected' && payment.status !== 'Void') throw new Error('Due date can only be changed while payment is Uncollected or Void');
    const dueDate = data.dueDate ? new Date(data.dueDate) : null;
    // Maturity date restriction removed as per request
    updateFields.dueDate = dueDate;
  }
  if (data.receivedDate !== undefined) {
    const recDate = data.receivedDate ? new Date(data.receivedDate) : null;
    if (recDate && recDate > new Date()) {
      throw new Error('Received date cannot be in the future');
    }
    updateFields.receivedDate = recDate;
  }

  if (Object.keys(updateFields).length === 0) {
    throw new Error('No valid fields to update');
  }

  return prisma.payment.update({ where: { id: paymentId }, data: updateFields });
}

export async function reactivatePayment(paymentId: number) {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { id: paymentId },
      include: { invoice: { include: { customer: true } } }
    });
    if (!payment) throw new Error('Payment not found');
    if (payment.status !== 'Void') throw new Error('Payment is not voided');

    const payAmount = payment.amount;
    const invoice = payment.invoice;
    const customer = invoice.customer;

    const originalStatus = (payment.paymentMethod === 'Cash' || payment.paymentMethod === 'Credit') ? 'Collected' : 'Uncollected';

    if (originalStatus === 'Collected') {
      if (payAmount > invoice.remainingPayment) {
        throw new Error('Cannot reactivate payment: amount exceeds remaining balance.');
      }
      const updatedRemaining = Math.max(0, invoice.remainingPayment - payAmount);
      const updatedTotalPayed = invoice.totalPayed + payAmount;
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { remainingPayment: updatedRemaining, totalPayed: updatedTotalPayed, status: updatedRemaining <= 0 ? 'Paid' : 'Active' }
      });
      const custUpdateData: any = { balance: { decrement: payAmount }, totalPayed: { increment: payAmount } };
      if (payment.paymentMethod === 'Credit') {
        if ((customer.extraPayed || 0) < payAmount) {
          throw new Error('Cannot reactivate: customer does not have sufficient credit balance.');
        }
        custUpdateData.extraPayed = { decrement: payAmount };
      } else {
        custUpdateData.totalCashPayed = { increment: payAmount };
        if (invoice.salesType === 'Credit') {
          custUpdateData.totalCreditPayed = { increment: payAmount };
          custUpdateData.totalCredit = { decrement: payAmount };
        }
      }
      await tx.customer.update({ where: { id: customer.id }, data: custUpdateData });
    } else {
      await tx.invoice.update({
        where: { id: invoice.id },
        data: { uncollectedPayment: invoice.uncollectedPayment + payAmount }
      });
      await tx.customer.update({ where: { id: customer.id }, data: { uncollectedCheque: { increment: payAmount } } });
    }

    await tx.payment.update({ where: { id: paymentId }, data: { status: originalStatus } });
  });
}
