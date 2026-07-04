import prisma from '../config/database';

export async function createInvoice(data: any) {
  let settings = await prisma.systemSettings.findFirst();
  if (!settings) {
    settings = await prisma.systemSettings.create({
      data: { id: 1, withholdPercent: 2.0, creditGraceDays: 30, cashGraceDays: 3 }
    });
  }

  const customer = await prisma.customer.findUnique({ where: { id: parseInt(data.customerId) } });
  const valAmount = parseFloat(data.amount);
  let computedWithhold = 0;
  if (data.includeWithhold) {
    computedWithhold = (settings.withholdPercent / 100) * valAmount;
  }
  const computedRemaining = valAmount - computedWithhold;

  const baseDate = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
  const computedPaymentDate = new Date(baseDate);
  if (data.salesType === 'Credit') {
    const graceDays = (customer && customer.waitDays) ? customer.waitDays : settings.creditGraceDays;
    computedPaymentDate.setDate(computedPaymentDate.getDate() + graceDays);
  } else {
    computedPaymentDate.setDate(computedPaymentDate.getDate() + settings.cashGraceDays);
  }

  const existing = await prisma.invoice.findUnique({ where: { invoiceNumber: data.invoiceNumber } });
  if (existing) throw new Error(`Invoice number "${data.invoiceNumber}" already exists`);

  const newInvoice = await prisma.invoice.create({
    data: {
      customerId: parseInt(data.customerId),
      invoiceNumber: data.invoiceNumber,
      invoiceDate: data.invoiceDate ? new Date(data.invoiceDate) : new Date(),
      salesRepId: data.salesRepId ? parseInt(data.salesRepId) : null,
      salesType: data.salesType || 'Credit',
      amount: valAmount,
      paymentDate: computedPaymentDate,
      totalPayed: 0,
      uncollectedPayment: 0,
      remainingPayment: computedRemaining,
      status: 'Active',
      includeWithhold: Boolean(data.includeWithhold),
      fsNumber: data.fsNumber || null,
      importedDate: data.importedDate ? new Date(data.importedDate) : null,
      importedBy: data.importedBy || null,
      withhold: computedWithhold,
      payedIn: data.payedIn || null,
      invoicedDate: data.invoicedDate ? new Date(data.invoicedDate) : null,
      crv: data.crv || null
    }
  });

  if (customer) {
    const updatedTotalPurchase = (customer.totalPurchase || 0) + valAmount;
    const updatedTotalCredit = (data.salesType === 'Credit') ? (customer.totalCredit || 0) + computedRemaining : (customer.totalCredit || 0);
    const updatedBalance = (customer.balance || 0) + computedRemaining;
    await prisma.customer.update({
      where: { id: customer.id },
      data: { totalPurchase: updatedTotalPurchase, totalCredit: updatedTotalCredit, balance: updatedBalance }
    });
  }

  return newInvoice;
}

export async function updateInvoice(invoiceId: number, data: any) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { customer: true } });
    if (!invoice) throw new Error('Invoice not found');

    const oldRemaining = invoice.remainingPayment;
    let settings = await tx.systemSettings.findFirst();
    if (!settings) {
      settings = await tx.systemSettings.create({
        data: { id: 1, withholdPercent: 2.0, creditGraceDays: 30, cashGraceDays: 3 }
      });
    }

    const valAmount = data.amount !== undefined ? parseFloat(data.amount) : invoice.amount;
    const valIncludeWithhold = data.includeWithhold !== undefined ? Boolean(data.includeWithhold) : invoice.includeWithhold;
    let computedWithhold = 0;
    if (valIncludeWithhold) {
      computedWithhold = (settings.withholdPercent / 100) * valAmount;
    }
    const computedRemaining = Math.max(0, valAmount - computedWithhold - invoice.totalPayed);
    const balanceAdjustment = computedRemaining - oldRemaining;
    const purchaseAdjustment = valAmount - invoice.amount;

    const custUpdateData: any = {
      balance: { increment: balanceAdjustment },
      totalPurchase: { increment: purchaseAdjustment }
    };
    if ((data.salesType || invoice.salesType) === 'Credit') {
      custUpdateData.totalCredit = { increment: balanceAdjustment };
    }
    await tx.customer.update({ where: { id: invoice.customerId }, data: custUpdateData });

    const valInvoiceDate = data.invoiceDate ? new Date(data.invoiceDate) : invoice.invoiceDate;
    const valSalesType = data.salesType || invoice.salesType;
    const baseDateForGrace = valInvoiceDate ? new Date(valInvoiceDate) : new Date();
    const computedPaymentDate = new Date(baseDateForGrace);
    if (valSalesType === 'Credit') {
      const graceDays = (invoice.customer && invoice.customer.waitDays) ? invoice.customer.waitDays : settings.creditGraceDays;
      computedPaymentDate.setDate(computedPaymentDate.getDate() + graceDays);
    } else {
      computedPaymentDate.setDate(computedPaymentDate.getDate() + settings.cashGraceDays);
    }

    return tx.invoice.update({
      where: { id: invoiceId },
      data: {
        invoiceNumber: data.invoiceNumber || invoice.invoiceNumber,
        invoiceDate: valInvoiceDate,
        amount: valAmount,
        salesType: valSalesType,
        paymentDate: computedPaymentDate,
        includeWithhold: valIncludeWithhold,
        remainingPayment: computedRemaining,
        fsNumber: data.fsNumber || invoice.fsNumber,
        crv: data.crv || invoice.crv
      }
    });
  });
}

export async function deleteInvoice(invoiceId: number) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId }, include: { payments: true } });
    if (!invoice) throw new Error('Invoice not found');

    const custRevertData: any = {
      balance: { decrement: invoice.remainingPayment },
      totalPurchase: { decrement: invoice.amount }
    };
    if (invoice.salesType === 'Credit') {
      custRevertData.totalCredit = { decrement: invoice.remainingPayment };
    }
    for (const payment of invoice.payments) {
      if (payment.status === 'Collected') {
        custRevertData.totalPayed = { decrement: payment.amount };
        if (invoice.salesType === 'Credit') {
          custRevertData.totalCreditPayed = { decrement: payment.amount };
        } else {
          custRevertData.totalCashPayed = { decrement: payment.amount };
        }
      } else if (payment.status === 'Uncollected') {
        custRevertData.uncollectedCheque = { decrement: payment.amount };
      } else if (payment.status === 'Bounced') {
        custRevertData.bouncedCheques = { decrement: payment.amount };
      }
    }
    await tx.customer.update({ where: { id: invoice.customerId }, data: custRevertData });
    await tx.payment.deleteMany({ where: { invoiceId } });
    await tx.invoice.delete({ where: { id: invoiceId } });
  });
}

export async function voidInvoice(invoiceId: number) {
  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new Error('Invoice not found');
    if (invoice.status === 'Void') throw new Error('Invoice is already voided');

    const remaining = invoice.remainingPayment;
    const custVoidData: any = { balance: { decrement: remaining } };
    if (invoice.salesType === 'Credit') {
      custVoidData.totalCredit = { decrement: remaining };
    }
    await tx.customer.update({ where: { id: invoice.customerId }, data: custVoidData });

    return tx.invoice.update({
      where: { id: invoiceId },
      data: { status: 'Void', remainingPayment: 0 }
    });
  });
}
