import prisma from '../config/database';

export async function ensureDefaultEmployee() {
  let defaultEmployee = await prisma.employee.findFirst();
  if (!defaultEmployee) {
    const defaultDept = await prisma.department.findFirst();
    const departmentId = defaultDept ? defaultDept.id : 1;
    defaultEmployee = await prisma.employee.create({
      data: { firstName: 'Default', middleName: '', lastName: 'Employee', idNumber: 'DEFAULT001', departmentId }
    });
  }
  return defaultEmployee;
}

export async function importInvoice(data: any) {
  return prisma.$transaction(async (tx) => {
    const customerName = data.customer;
    if (!customerName || !customerName.trim()) {
      throw new Error('Customer name is required for import');
    }

    let customer = await tx.customer.findFirst({ where: { customerName: customerName.trim() } });
    if (!customer) {
      customer = await tx.customer.create({
        data: {
          customerName: customerName.trim(),
          tinNumber: `TEMP-${Date.now()}`,
          balance: 0,
          totalPurchase: 0,
          totalPayed: 0,
          totalCredit: 0,
          totalCash: 0,
          totalCashPayed: 0,
          totalCreditPayed: 0,
          uncollectedCheque: 0,
          bouncedCheques: 0
        }
      });
    }

    const defaultEmployee = await ensureDefaultEmployee();
    if (!defaultEmployee) throw new Error('No employee found to assign as sales rep');

    const baseDate = data.invoiceDate ? new Date(data.invoiceDate) : new Date();
    let salesType = data.salesType || 'Credit';
    if (salesType === 'Cash') {
      salesType = 'Cash';
    } else {
      salesType = 'Credit';
    }

    let settings = await tx.systemSettings.findFirst();
    if (!settings) {
      settings = await tx.systemSettings.create({
        data: { id: 1, withholdPercent: 2.0, creditGraceDays: 30, cashGraceDays: 3 }
      });
    }

    const valAmount = parseFloat(data.amount) || 0;
    let computedWithhold = 0;
    if (data.includeWithhold) {
      computedWithhold = (settings.withholdPercent / 100) * valAmount;
    }
    const computedRemaining = valAmount - computedWithhold;

    const computedPaymentDate = new Date(baseDate);
    if (salesType === 'Credit') {
      const graceDays = (customer && customer.waitDays) ? customer.waitDays : settings.creditGraceDays;
      computedPaymentDate.setDate(computedPaymentDate.getDate() + graceDays);
    } else {
      computedPaymentDate.setDate(computedPaymentDate.getDate() + settings.cashGraceDays);
    }

    const fsNumber = data.fsNumber || null;

    const newInvoice = await tx.invoice.create({
      data: {
        customerId: customer.id,
        invoiceDate: baseDate,
        invoiceNumber: data.invoiceNumber || null,
        salesRepId: defaultEmployee.id,
        salesType,
        amount: valAmount,
        paymentDate: computedPaymentDate,
        totalPayed: 0,
        uncollectedPayment: 0,
        remainingPayment: computedRemaining,
        status: 'Active',
        includeWithhold: Boolean(data.includeWithhold),
        fsNumber,
        importedDate: new Date(),
        importedBy: data.importedBy || 'SYSTEM',
        withhold: computedWithhold,
        payedIn: data.payedIn || null,
        invoicedDate: data.invoicedDate ? new Date(data.invoicedDate) : baseDate,
        crv: data.crv || null
      }
    });

    await tx.customer.update({
      where: { id: customer.id },
      data: {
        totalPurchase: { increment: valAmount },
        totalCredit: salesType === 'Credit' ? { increment: computedRemaining } : undefined,
        balance: { increment: computedRemaining }
      }
    });

    return newInvoice;
  });
}
