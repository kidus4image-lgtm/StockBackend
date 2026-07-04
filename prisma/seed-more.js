const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Adding more invoices & payments...\n');

  // Fetch existing data to reference
  const customers = await prisma.customer.findMany({ orderBy: { id: 'asc' } });
  const employees = await prisma.employee.findMany({ orderBy: { id: 'asc' } });
  const banks = await prisma.bank.findMany({ orderBy: { id: 'asc' } });

  if (customers.length < 5 || employees.length < 3 || banks.length < 3) {
    console.error('❌ Not enough base data. Run seed.js first.');
    return;
  }

  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;
  function daysAgo(d) { return new Date(now.getTime() - d * dayMs); }
  function daysFromNow(d) { return new Date(now.getTime() + d * dayMs); }

  const bankRef = (idx) => {
    const b = banks[idx % banks.length];
    return `${b.bankName} (${b.accountNumber.slice(-4)})`;
  };

  const invoicePayments = [
    // ──── BATCH 1: More PAID invoices (historical) ────
    { inv: { customerId: customers[0].id, invoiceNumber: 'INV-2025-019', invoiceDate: daysAgo(120), salesRepId: employees[0].id, salesType: 'Credit', amount: 95000, paymentDate: daysAgo(90), totalPayed: 95000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-019', crv: 'CRV-019' },
      payments: [
        { amount: 60000, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-201', status: 'Collected', receivedDate: daysAgo(100) },
        { amount: 35000, paymentMethod: 'Cheque', bank: bankRef(0), chequeNumber: 'CHQ-6001', status: 'Collected', dueDate: daysAgo(92), receivedDate: daysAgo(105) },
      ]
    },
    { inv: { customerId: customers[1].id, invoiceNumber: 'INV-2025-020', invoiceDate: daysAgo(100), salesRepId: employees[0].id, salesType: 'Cash', amount: 32000, paymentDate: daysAgo(97), totalPayed: 32000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-020' },
      payments: [
        { amount: 32000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-202', status: 'Collected', receivedDate: daysAgo(97) },
      ]
    },
    { inv: { customerId: customers[2].id, invoiceNumber: 'INV-2025-021', invoiceDate: daysAgo(80), salesRepId: employees[1].id, salesType: 'Credit', amount: 180000, paymentDate: daysAgo(50), totalPayed: 180000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-021', crv: 'CRV-021' },
      payments: [
        { amount: 100000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-203', status: 'Collected', receivedDate: daysAgo(65) },
        { amount: 50000, paymentMethod: 'Cheque', bank: bankRef(2), chequeNumber: 'CHQ-6002', status: 'Collected', dueDate: daysAgo(55), receivedDate: daysAgo(60) },
        { amount: 30000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-204', status: 'Collected', receivedDate: daysAgo(52) },
      ]
    },
    { inv: { customerId: customers[5].id, invoiceNumber: 'INV-2025-022', invoiceDate: daysAgo(150), salesRepId: employees[2].id, salesType: 'Credit', amount: 45000, paymentDate: daysAgo(120), totalPayed: 45000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-022' },
      payments: [
        { amount: 45000, paymentMethod: 'Cheque', bank: bankRef(3), chequeNumber: 'CHQ-6003', status: 'Collected', dueDate: daysAgo(125), receivedDate: daysAgo(130) },
      ]
    },
    { inv: { customerId: customers[8].id, invoiceNumber: 'INV-2025-023', invoiceDate: daysAgo(75), salesRepId: employees[2].id, salesType: 'Cash', amount: 22000, paymentDate: daysAgo(72), totalPayed: 22000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-023', crv: 'CRV-023' },
      payments: [
        { amount: 22000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-205', status: 'Collected', receivedDate: daysAgo(72) },
      ]
    },

    // ──── BATCH 2: More ACTIVE invoices ────
    { inv: { customerId: customers[0].id, invoiceNumber: 'INV-2025-024', invoiceDate: daysAgo(8), salesRepId: employees[0].id, salesType: 'Credit', amount: 125000, paymentDate: daysFromNow(22), totalPayed: 40000, uncollectedPayment: 25000, remainingPayment: 85000, status: 'Active', fsNumber: 'FS-024', crv: 'CRV-024' },
      payments: [
        { amount: 40000, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-206', status: 'Collected', receivedDate: daysAgo(5) },
        { amount: 25000, paymentMethod: 'Cheque', bank: bankRef(0), chequeNumber: 'CHQ-6004', status: 'Uncollected', dueDate: daysFromNow(12), receivedDate: daysAgo(4) },
      ]
    },
    { inv: { customerId: customers[3].id, invoiceNumber: 'INV-2025-025', invoiceDate: daysAgo(4), salesRepId: employees[1].id, salesType: 'Credit', amount: 68000, paymentDate: daysFromNow(26), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 68000, status: 'Active', fsNumber: 'FS-025' },
      payments: []
    },
    { inv: { customerId: customers[4].id, invoiceNumber: 'INV-2025-026', invoiceDate: daysAgo(6), salesRepId: employees[2].id, salesType: 'Credit', amount: 230000, paymentDate: daysFromNow(24), totalPayed: 80000, uncollectedPayment: 0, remainingPayment: 150000, status: 'Active', fsNumber: 'FS-026', crv: 'CRV-026' },
      payments: [
        { amount: 50000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-207', status: 'Collected', receivedDate: daysAgo(4) },
        { amount: 30000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-208', status: 'Collected', receivedDate: daysAgo(2) },
      ]
    },
    { inv: { customerId: customers[6].id, invoiceNumber: 'INV-2025-027', invoiceDate: daysAgo(3), salesRepId: employees[0].id, salesType: 'Cash', amount: 15500, paymentDate: daysFromNow(1), totalPayed: 15500, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-027' },
      payments: [
        { amount: 15500, paymentMethod: 'Cash', bank: bankRef(3), slipNumber: 'SLIP-209', status: 'Collected', receivedDate: daysAgo(2) },
      ]
    },
    { inv: { customerId: customers[7].id, invoiceNumber: 'INV-2025-028', invoiceDate: daysAgo(12), salesRepId: employees[1].id, salesType: 'Credit', amount: 72000, paymentDate: daysFromNow(18), totalPayed: 20000, uncollectedPayment: 20000, remainingPayment: 52000, status: 'Active', fsNumber: 'FS-028', crv: 'CRV-028' },
      payments: [
        { amount: 20000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-210', status: 'Collected', receivedDate: daysAgo(8) },
        { amount: 20000, paymentMethod: 'Cheque', bank: bankRef(1), chequeNumber: 'CHQ-6005', status: 'Uncollected', dueDate: daysFromNow(8), receivedDate: daysAgo(7) },
      ]
    },
    { inv: { customerId: customers[9].id, invoiceNumber: 'INV-2025-029', invoiceDate: daysAgo(2), salesRepId: employees[0].id, salesType: 'Credit', amount: 55000, paymentDate: daysFromNow(28), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 55000, status: 'Active', fsNumber: 'FS-029' },
      payments: []
    },
    { inv: { customerId: customers[10].id, invoiceNumber: 'INV-2025-030', invoiceDate: daysAgo(1), salesRepId: employees[1].id, salesType: 'Cash', amount: 9800, paymentDate: daysFromNow(2), totalPayed: 9800, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-030' },
      payments: [
        { amount: 9800, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-211', status: 'Collected', receivedDate: daysAgo(1) },
      ]
    },

    // ──── BATCH 3: More OVERDUE invoices ────
    { inv: { customerId: customers[1].id, invoiceNumber: 'INV-2025-031', invoiceDate: daysAgo(38), salesRepId: employees[0].id, salesType: 'Credit', amount: 48000, paymentDate: daysAgo(5), totalPayed: 10000, uncollectedPayment: 0, remainingPayment: 38000, status: 'Active', fsNumber: 'FS-031', crv: 'CRV-031' },
      payments: [
        { amount: 10000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-212', status: 'Collected', receivedDate: daysAgo(20) },
      ]
    },
    { inv: { customerId: customers[4].id, invoiceNumber: 'INV-2025-032', invoiceDate: daysAgo(34), salesRepId: employees[2].id, salesType: 'Credit', amount: 115000, paymentDate: daysAgo(2), totalPayed: 50000, uncollectedPayment: 15000, remainingPayment: 65000, status: 'Active', fsNumber: 'FS-032' },
      payments: [
        { amount: 35000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-213', status: 'Collected', receivedDate: daysAgo(15) },
        { amount: 15000, paymentMethod: 'Cheque', bank: bankRef(2), chequeNumber: 'CHQ-6006', status: 'Uncollected', dueDate: daysAgo(1), receivedDate: daysAgo(12) },
        { amount: 15000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-214', status: 'Collected', receivedDate: daysAgo(8) },
      ]
    },
    { inv: { customerId: customers[11].id, invoiceNumber: 'INV-2025-033', invoiceDate: daysAgo(36), salesRepId: employees[2].id, salesType: 'Credit', amount: 28000, paymentDate: daysAgo(4), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 28000, status: 'Active', fsNumber: 'FS-033' },
      payments: []
    },

    // ──── BATCH 4: More CRITICAL invoices ────
    { inv: { customerId: customers[2].id, invoiceNumber: 'INV-2025-034', invoiceDate: daysAgo(55), salesRepId: employees[1].id, salesType: 'Credit', amount: 195000, paymentDate: daysAgo(18), totalPayed: 60000, uncollectedPayment: 0, remainingPayment: 135000, status: 'Active', fsNumber: 'FS-034', crv: 'CRV-034' },
      payments: [
        { amount: 40000, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-215', status: 'Collected', receivedDate: daysAgo(30) },
        { amount: 20000, paymentMethod: 'Cheque', bank: bankRef(0), chequeNumber: 'CHQ-6007', status: 'Collected', dueDate: daysAgo(22), receivedDate: daysAgo(28) },
      ]
    },
    { inv: { customerId: customers[5].id, invoiceNumber: 'INV-2025-035', invoiceDate: daysAgo(65), salesRepId: employees[2].id, salesType: 'Credit', amount: 78000, paymentDate: daysAgo(25), totalPayed: 20000, uncollectedPayment: 0, remainingPayment: 58000, status: 'Active', fsNumber: 'FS-035' },
      payments: [
        { amount: 20000, paymentMethod: 'Cash', bank: bankRef(3), slipNumber: 'SLIP-216', status: 'Collected', receivedDate: daysAgo(40) },
      ]
    },
    { inv: { customerId: customers[9].id, invoiceNumber: 'INV-2025-036', invoiceDate: daysAgo(50), salesRepId: employees[0].id, salesType: 'Credit', amount: 140000, paymentDate: daysAgo(12), totalPayed: 30000, uncollectedPayment: 20000, remainingPayment: 110000, status: 'Active', fsNumber: 'FS-036', crv: 'CRV-036' },
      payments: [
        { amount: 30000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-217', status: 'Collected', receivedDate: daysAgo(25) },
        { amount: 20000, paymentMethod: 'Cheque', bank: bankRef(1), chequeNumber: 'CHQ-6008', status: 'Uncollected', dueDate: daysAgo(8), receivedDate: daysAgo(22) },
      ]
    },
    { inv: { customerId: customers[7].id, invoiceNumber: 'INV-2025-037', invoiceDate: daysAgo(58), salesRepId: employees[1].id, salesType: 'Credit', amount: 62000, paymentDate: daysAgo(22), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 62000, status: 'Active', fsNumber: 'FS-037' },
      payments: []
    },

    // ──── BATCH 5: Bounced cheque scenarios ────
    { inv: { customerId: customers[10].id, invoiceNumber: 'INV-2025-038', invoiceDate: daysAgo(42), salesRepId: employees[1].id, salesType: 'Credit', amount: 88000, paymentDate: daysAgo(9), totalPayed: 25000, uncollectedPayment: 0, remainingPayment: 63000, status: 'Active', fsNumber: 'FS-038', crv: 'CRV-038' },
      payments: [
        { amount: 25000, paymentMethod: 'Cash', bank: bankRef(3), slipNumber: 'SLIP-218', status: 'Collected', receivedDate: daysAgo(25) },
        { amount: 18000, paymentMethod: 'Cheque', bank: bankRef(3), chequeNumber: 'CHQ-6009', status: 'Bounced', dueDate: daysAgo(15), receivedDate: daysAgo(22) },
      ]
    },
    { inv: { customerId: customers[3].id, invoiceNumber: 'INV-2025-039', invoiceDate: daysAgo(48), salesRepId: employees[1].id, salesType: 'Credit', amount: 55000, paymentDate: daysAgo(14), totalPayed: 15000, uncollectedPayment: 0, remainingPayment: 40000, status: 'Active', fsNumber: 'FS-039' },
      payments: [
        { amount: 15000, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-219', status: 'Collected', receivedDate: daysAgo(30) },
        { amount: 12000, paymentMethod: 'Cheque', bank: bankRef(0), chequeNumber: 'CHQ-6010', status: 'Bounced', dueDate: daysAgo(20), receivedDate: daysAgo(28) },
      ]
    },

    // ──── BATCH 6: Recent large transactions ────
    { inv: { customerId: customers[8].id, invoiceNumber: 'INV-2025-040', invoiceDate: daysAgo(14), salesRepId: employees[2].id, salesType: 'Credit', amount: 420000, paymentDate: daysFromNow(16), totalPayed: 150000, uncollectedPayment: 80000, remainingPayment: 270000, status: 'Active', fsNumber: 'FS-040', crv: 'CRV-040' },
      payments: [
        { amount: 100000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-220', status: 'Collected', receivedDate: daysAgo(10) },
        { amount: 50000, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-221', status: 'Collected', receivedDate: daysAgo(7) },
        { amount: 80000, paymentMethod: 'Cheque', bank: bankRef(2), chequeNumber: 'CHQ-6011', status: 'Uncollected', dueDate: daysFromNow(6), receivedDate: daysAgo(5) },
      ]
    },
    { inv: { customerId: customers[6].id, invoiceNumber: 'INV-2025-041', invoiceDate: daysAgo(11), salesRepId: employees[0].id, salesType: 'Credit', amount: 175000, paymentDate: daysFromNow(19), totalPayed: 75000, uncollectedPayment: 40000, remainingPayment: 100000, status: 'Active', fsNumber: 'FS-041' },
      payments: [
        { amount: 75000, paymentMethod: 'Cash', bank: bankRef(3), slipNumber: 'SLIP-222', status: 'Collected', receivedDate: daysAgo(7) },
        { amount: 40000, paymentMethod: 'Cheque', bank: bankRef(3), chequeNumber: 'CHQ-6012', status: 'Uncollected', dueDate: daysFromNow(9), receivedDate: daysAgo(5) },
      ]
    },
    { inv: { customerId: customers[1].id, invoiceNumber: 'INV-2025-042', invoiceDate: daysAgo(9), salesRepId: employees[0].id, salesType: 'Credit', amount: 310000, paymentDate: daysFromNow(21), totalPayed: 100000, uncollectedPayment: 60000, remainingPayment: 210000, status: 'Active', fsNumber: 'FS-042', crv: 'CRV-042' },
      payments: [
        { amount: 70000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-223', status: 'Collected', receivedDate: daysAgo(6) },
        { amount: 30000, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-224', status: 'Collected', receivedDate: daysAgo(3) },
        { amount: 60000, paymentMethod: 'Cheque', bank: bankRef(1), chequeNumber: 'CHQ-6013', status: 'Uncollected', dueDate: daysFromNow(12), receivedDate: daysAgo(4) },
      ]
    },

    // ──── BATCH 7: Small cash invoices (today / yesterday) ────
    { inv: { customerId: customers[0].id, invoiceNumber: 'INV-2025-043', invoiceDate: daysAgo(0), salesRepId: employees[0].id, salesType: 'Cash', amount: 5200, paymentDate: daysFromNow(3), totalPayed: 5200, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-043' },
      payments: [
        { amount: 5200, paymentMethod: 'Cash', bank: bankRef(0), slipNumber: 'SLIP-225', status: 'Collected', receivedDate: daysAgo(0) },
      ]
    },
    { inv: { customerId: customers[5].id, invoiceNumber: 'INV-2025-044', invoiceDate: daysAgo(0), salesRepId: employees[2].id, salesType: 'Cash', amount: 7800, paymentDate: daysFromNow(3), totalPayed: 7800, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-044' },
      payments: [
        { amount: 7800, paymentMethod: 'Cash', bank: bankRef(2), slipNumber: 'SLIP-226', status: 'Collected', receivedDate: daysAgo(0) },
      ]
    },
    { inv: { customerId: customers[11].id, invoiceNumber: 'INV-2025-045', invoiceDate: daysAgo(1), salesRepId: employees[2].id, salesType: 'Cash', amount: 3400, paymentDate: daysFromNow(2), totalPayed: 3400, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-045' },
      payments: [
        { amount: 3400, paymentMethod: 'Cash', bank: bankRef(1), slipNumber: 'SLIP-227', status: 'Collected', receivedDate: daysAgo(1) },
      ]
    },
    { inv: { customerId: customers[4].id, invoiceNumber: 'INV-2025-046', invoiceDate: daysAgo(0), salesRepId: employees[2].id, salesType: 'Cash', amount: 11200, paymentDate: daysFromNow(3), totalPayed: 11200, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-046', crv: 'CRV-046' },
      payments: [
        { amount: 11200, paymentMethod: 'Cash', bank: bankRef(3), slipNumber: 'SLIP-228', status: 'Collected', receivedDate: daysAgo(0) },
      ]
    },

    // ──── BATCH 8: Void invoices ────
    { inv: { customerId: customers[7].id, invoiceNumber: 'INV-2025-047', invoiceDate: daysAgo(30), salesRepId: employees[1].id, salesType: 'Credit', amount: 25000, paymentDate: daysAgo(5), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 0, status: 'Void', fsNumber: 'FS-047' },
      payments: []
    },
    { inv: { customerId: customers[11].id, invoiceNumber: 'INV-2025-048', invoiceDate: daysAgo(20), salesRepId: employees[2].id, salesType: 'Cash', amount: 6500, paymentDate: daysAgo(17), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 0, status: 'Void', fsNumber: 'FS-048' },
      payments: []
    },
  ];

  let invoiceCount = 0;
  let paymentCount = 0;

  for (const { inv, payments } of invoicePayments) {
    const invoice = await prisma.invoice.create({ data: inv });
    invoiceCount++;

    for (const pmt of payments) {
      await prisma.payment.create({
        data: { ...pmt, invoiceId: invoice.id }
      });
      paymentCount++;
    }

    // Update customer aggregates
    const totalPayed = payments.filter(p => p.status === 'Collected').reduce((s, p) => s + p.amount, 0);
    const uncollected = payments.filter(p => p.status === 'Uncollected').reduce((s, p) => s + p.amount, 0);
    const bounced = payments.filter(p => p.status === 'Bounced').reduce((s, p) => s + p.amount, 0);
    const cashPayed = payments.filter(p => p.paymentMethod === 'Cash' && p.status === 'Collected').reduce((s, p) => s + p.amount, 0);

    await prisma.customer.update({
      where: { id: inv.customerId },
      data: {
        totalPurchase: { increment: inv.amount },
        totalCredit: inv.salesType === 'Credit' ? { increment: inv.amount } : undefined,
        totalCash: inv.salesType === 'Cash' ? { increment: inv.amount } : undefined,
        balance: { increment: inv.remainingPayment },
        totalPayed: { increment: totalPayed },
        totalCashPayed: { increment: cashPayed },
        uncollectedCheque: { increment: uncollected },
        bouncedCheques: { increment: bounced },
      }
    });
  }

  console.log(`✅ ${invoiceCount} more invoices created`);
  console.log(`✅ ${paymentCount} more payments created`);
  console.log('\n🎉 Additional data seeded!');
}

main()
  .catch((e) => { console.error('❌ Seed error:', e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
