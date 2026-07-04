const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...\n');

  // ─── 0. CLEANUP ────────────────────────────────────────────────
  console.log('🧹 Cleaning database tables...');
  await prisma.orderItemAllocation.deleteMany({});
  await prisma.orderItem.deleteMany({});
  await prisma.order.deleteMany({});
  await prisma.inventoryAdjustment.deleteMany({});
  await prisma.batch.deleteMany({});
  await prisma.product.deleteMany({});
  await prisma.user.deleteMany({});
  await prisma.payment.deleteMany({});
  await prisma.invoice.deleteMany({});
  await prisma.reminder.deleteMany({});
  await prisma.customer.deleteMany({});
  await prisma.bank.deleteMany({});
  await prisma.employee.deleteMany({});
  await prisma.department.deleteMany({});
  console.log('✅ Database cleaned.');

  // ─── 1. DEPARTMENTS ───────────────────────────────────────────
  const departments = await Promise.all([
    prisma.department.upsert({ where: { departmentName: 'Sales' }, update: {}, create: { departmentName: 'Sales' } }),
    prisma.department.upsert({ where: { departmentName: 'Finance' }, update: {}, create: { departmentName: 'Finance' } }),
    prisma.department.upsert({ where: { departmentName: 'Logistics' }, update: {}, create: { departmentName: 'Logistics' } }),
    prisma.department.upsert({ where: { departmentName: 'Marketing' }, update: {}, create: { departmentName: 'Marketing' } }),
  ]);
  console.log(`✅ ${departments.length} departments ready`);

  // ─── 2. EMPLOYEES (Sales Reps) ────────────────────────────────
  const employeeData = [
    { firstName: 'Abebe', middleName: 'Kebede', lastName: 'Tadesse', idNumber: 'EMP-001', departmentId: departments[0].id },
    { firstName: 'Sara', middleName: 'Hailu', lastName: 'Mulugeta', idNumber: 'EMP-002', departmentId: departments[0].id },
    { firstName: 'Daniel', middleName: 'Tesfaye', lastName: 'Girma', idNumber: 'EMP-003', departmentId: departments[0].id },
    { firstName: 'Helen', middleName: 'Amare', lastName: 'Bekele', idNumber: 'EMP-004', departmentId: departments[1].id },
    { firstName: 'Yonas', middleName: 'Dawit', lastName: 'Mekonnen', idNumber: 'EMP-005', departmentId: departments[2].id },
    { firstName: 'Meron', middleName: 'Fikru', lastName: 'Assefa', idNumber: 'EMP-006', departmentId: departments[3].id },
  ];
  const employees = [];
  for (const emp of employeeData) {
    const e = await prisma.employee.upsert({ where: { idNumber: emp.idNumber }, update: {}, create: emp });
    employees.push(e);
  }
  console.log(`✅ ${employees.length} employees ready`);

  // ─── 3. BANKS ─────────────────────────────────────────────────
  const bankData = [
    { bankName: 'Awash Bank', branchName: 'Bole Branch', accountNumber: '1000045678901' },
    { bankName: 'Commercial Bank of Ethiopia', branchName: 'Mexico Branch', accountNumber: '2000098765432' },
    { bankName: 'Dashen Bank', branchName: 'Kazanchis Branch', accountNumber: '3000012345678' },
    { bankName: 'Abyssinia Bank', branchName: 'Sarbet Branch', accountNumber: '4000056789012' },
  ];
  const banks = [];
  for (const b of bankData) {
    const bank = await prisma.bank.create({ data: b });
    banks.push(bank);
  }
  console.log(`✅ ${banks.length} banks created`);

  // ─── 4. CUSTOMERS ─────────────────────────────────────────────
  const customerData = [
    { customerName: 'Ethio Coffee Export PLC', tinNumber: 'TIN-10001', address: 'Addis Ababa, Bole Sub City', phoneNumber: '+251911223344', contactPerson: 'Mr. Tadesse', salesRepId: employees[0].id },
    { customerName: 'Habesha Breweries SC', tinNumber: 'TIN-10002', address: 'Debre Birhan', phoneNumber: '+251922334455', contactPerson: 'Mr. Solomon', salesRepId: employees[0].id },
    { customerName: 'Anbessa City Bus Enterprise', tinNumber: 'TIN-10003', address: 'Addis Ababa, Yeka', phoneNumber: '+251933445566', contactPerson: 'Ms. Tigist', salesRepId: employees[1].id },
    { customerName: 'Moha Soft Drinks Industry', tinNumber: 'TIN-10004', address: 'Addis Ababa, Nifas Silk', phoneNumber: '+251944556677', contactPerson: 'Mr. Belay', salesRepId: employees[1].id },
    { customerName: 'East Africa Bottling SC', tinNumber: 'TIN-10005', address: 'Addis Ababa, Akaki Kality', phoneNumber: '+251955667788', contactPerson: 'Ms. Helen', salesRepId: employees[2].id },
    { customerName: 'Sunshine Construction PLC', tinNumber: 'TIN-10006', address: 'Addis Ababa, Lideta', phoneNumber: '+251966778899', contactPerson: 'Mr. Kebede', salesRepId: employees[2].id },
    { customerName: 'BGI Ethiopia', tinNumber: 'TIN-10007', address: 'Addis Ababa, Gotera', phoneNumber: '+251977889900', contactPerson: 'Ms. Marta', salesRepId: employees[0].id },
    { customerName: 'Derba MIDROC Cement', tinNumber: 'TIN-10008', address: 'Addis Ababa, CMC', phoneNumber: '+251988990011', contactPerson: 'Mr. Asnake', salesRepId: employees[1].id },
    { customerName: 'Ethiopian Airlines Group', tinNumber: 'TIN-10009', address: 'Bole International Airport', phoneNumber: '+251911001122', contactPerson: 'Mr. Mesfin', salesRepId: employees[2].id },
    { customerName: 'Heineken Breweries SC', tinNumber: 'TIN-10010', address: 'Kilinto Industrial Park', phoneNumber: '+251922112233', contactPerson: 'Ms. Lily', salesRepId: employees[0].id },
    { customerName: 'Global Trading PLC', tinNumber: 'TIN-10011', address: 'Merkato, Addis Ababa', phoneNumber: '+251933223344', contactPerson: 'Mr. Ahmed', salesRepId: employees[1].id },
    { customerName: 'Dire Dawa Food Complex', tinNumber: 'TIN-10012', address: 'Dire Dawa', phoneNumber: '+251944334455', contactPerson: 'Mr. Omar', salesRepId: employees[2].id },
  ];
  const customers = [];
  for (const c of customerData) {
    const cust = await prisma.customer.create({ data: c });
    customers.push(cust);
  }
  console.log(`✅ ${customers.length} customers created`);

  // ─── 5. SYSTEM SETTINGS ───────────────────────────────────────
  await prisma.systemSettings.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1, withholdPercent: 2.0, creditGraceDays: 30, cashGraceDays: 3 }
  });
  console.log('✅ System settings ready');

  // ─── 6. INVOICES & PAYMENTS ───────────────────────────────────
  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;

  function daysAgo(d) { return new Date(now.getTime() - d * dayMs); }
  function daysFromNow(d) { return new Date(now.getTime() + d * dayMs); }

  const invoicePayments = [
    // PAID invoices
    { inv: { customerId: customers[0].id, invoiceNumber: 'INV-2025-001', invoiceDate: daysAgo(60), salesRepId: employees[0].id, salesType: 'Credit', amount: 50000, paymentDate: daysAgo(30), totalPayed: 50000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-001', crv: 'CRV-001' },
      payments: [
        { amount: 30000, paymentMethod: 'Cash', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, slipNumber: 'SLIP-101', status: 'Collected', receivedDate: daysAgo(45) },
        { amount: 20000, paymentMethod: 'Cheque', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5001', status: 'Collected', dueDate: daysAgo(35), receivedDate: daysAgo(40) },
      ]
    },
    { inv: { customerId: customers[1].id, invoiceNumber: 'INV-2025-002', invoiceDate: daysAgo(45), salesRepId: employees[0].id, salesType: 'Cash', amount: 25000, paymentDate: daysAgo(42), totalPayed: 25000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-002', crv: 'CRV-002' },
      payments: [
        { amount: 25000, paymentMethod: 'Cash', bank: `Commercial Bank of Ethiopia (${bankData[1].accountNumber.slice(-4)})`, slipNumber: 'SLIP-102', status: 'Collected', receivedDate: daysAgo(42) },
      ]
    },
    { inv: { customerId: customers[4].id, invoiceNumber: 'INV-2025-003', invoiceDate: daysAgo(90), salesRepId: employees[2].id, salesType: 'Credit', amount: 120000, paymentDate: daysAgo(60), totalPayed: 120000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-003' },
      payments: [
        { amount: 80000, paymentMethod: 'Cheque', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5002', status: 'Collected', dueDate: daysAgo(70), receivedDate: daysAgo(75) },
        { amount: 40000, paymentMethod: 'Cash', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, slipNumber: 'SLIP-103', status: 'Collected', receivedDate: daysAgo(65) },
      ]
    },

    // ACTIVE invoices (not yet due)
    { inv: { customerId: customers[2].id, invoiceNumber: 'INV-2025-004', invoiceDate: daysAgo(5), salesRepId: employees[1].id, salesType: 'Credit', amount: 75000, paymentDate: daysFromNow(25), totalPayed: 20000, uncollectedPayment: 0, remainingPayment: 55000, status: 'Active', fsNumber: 'FS-004', crv: 'CRV-004' },
      payments: [
        { amount: 20000, paymentMethod: 'Cash', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, slipNumber: 'SLIP-104', status: 'Collected', receivedDate: daysAgo(3) },
      ]
    },
    { inv: { customerId: customers[3].id, invoiceNumber: 'INV-2025-005', invoiceDate: daysAgo(2), salesRepId: employees[1].id, salesType: 'Credit', amount: 35000, paymentDate: daysFromNow(28), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 35000, status: 'Active', fsNumber: 'FS-005' },
      payments: []
    },
    { inv: { customerId: customers[6].id, invoiceNumber: 'INV-2025-006', invoiceDate: daysAgo(10), salesRepId: employees[0].id, salesType: 'Cash', amount: 18000, paymentDate: daysFromNow(5), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 18000, status: 'Active', fsNumber: 'FS-006' },
      payments: []
    },
    { inv: { customerId: customers[8].id, invoiceNumber: 'INV-2025-007', invoiceDate: daysAgo(3), salesRepId: employees[2].id, salesType: 'Credit', amount: 200000, paymentDate: daysFromNow(27), totalPayed: 50000, uncollectedPayment: 30000, remainingPayment: 150000, status: 'Active', fsNumber: 'FS-007', crv: 'CRV-007' },
      payments: [
        { amount: 50000, paymentMethod: 'Cash', bank: `Abyssinia Bank (${bankData[3].accountNumber.slice(-4)})`, slipNumber: 'SLIP-105', status: 'Collected', receivedDate: daysAgo(1) },
        { amount: 30000, paymentMethod: 'Cheque', bank: `Abyssinia Bank (${bankData[3].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5003', status: 'Uncollected', dueDate: daysFromNow(10), receivedDate: daysAgo(1) },
      ]
    },

    // OVERDUE invoices (due date passed within last 7 days)
    { inv: { customerId: customers[5].id, invoiceNumber: 'INV-2025-008', invoiceDate: daysAgo(35), salesRepId: employees[2].id, salesType: 'Credit', amount: 90000, paymentDate: daysAgo(3), totalPayed: 30000, uncollectedPayment: 0, remainingPayment: 60000, status: 'Active', fsNumber: 'FS-008', crv: 'CRV-008' },
      payments: [
        { amount: 30000, paymentMethod: 'Cash', bank: `Commercial Bank of Ethiopia (${bankData[1].accountNumber.slice(-4)})`, slipNumber: 'SLIP-106', status: 'Collected', receivedDate: daysAgo(10) },
      ]
    },
    { inv: { customerId: customers[7].id, invoiceNumber: 'INV-2025-009', invoiceDate: daysAgo(33), salesRepId: employees[1].id, salesType: 'Credit', amount: 45000, paymentDate: daysAgo(2), totalPayed: 10000, uncollectedPayment: 0, remainingPayment: 35000, status: 'Active', fsNumber: 'FS-009' },
      payments: [
        { amount: 10000, paymentMethod: 'Cash', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, slipNumber: 'SLIP-107', status: 'Collected', receivedDate: daysAgo(15) },
      ]
    },

    // CRITICAL invoices (due date passed more than 7 days ago)
    { inv: { customerId: customers[9].id, invoiceNumber: 'INV-2025-010', invoiceDate: daysAgo(60), salesRepId: employees[0].id, salesType: 'Credit', amount: 150000, paymentDate: daysAgo(20), totalPayed: 40000, uncollectedPayment: 20000, remainingPayment: 110000, status: 'Active', fsNumber: 'FS-010', crv: 'CRV-010' },
      payments: [
        { amount: 40000, paymentMethod: 'Cash', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, slipNumber: 'SLIP-108', status: 'Collected', receivedDate: daysAgo(30) },
        { amount: 20000, paymentMethod: 'Cheque', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5004', status: 'Uncollected', dueDate: daysAgo(10), receivedDate: daysAgo(25) },
      ]
    },
    { inv: { customerId: customers[10].id, invoiceNumber: 'INV-2025-011', invoiceDate: daysAgo(50), salesRepId: employees[1].id, salesType: 'Credit', amount: 65000, paymentDate: daysAgo(15), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 65000, status: 'Active', fsNumber: 'FS-011' },
      payments: []
    },
    { inv: { customerId: customers[11].id, invoiceNumber: 'INV-2025-012', invoiceDate: daysAgo(70), salesRepId: employees[2].id, salesType: 'Credit', amount: 85000, paymentDate: daysAgo(30), totalPayed: 15000, uncollectedPayment: 0, remainingPayment: 70000, status: 'Active', fsNumber: 'FS-012', crv: 'CRV-012' },
      payments: [
        { amount: 15000, paymentMethod: 'Cash', bank: `Commercial Bank of Ethiopia (${bankData[1].accountNumber.slice(-4)})`, slipNumber: 'SLIP-109', status: 'Collected', receivedDate: daysAgo(40) },
      ]
    },

    // VOID invoice
    { inv: { customerId: customers[0].id, invoiceNumber: 'INV-2025-013', invoiceDate: daysAgo(25), salesRepId: employees[0].id, salesType: 'Credit', amount: 10000, paymentDate: daysAgo(5), totalPayed: 0, uncollectedPayment: 0, remainingPayment: 0, status: 'Void', fsNumber: 'FS-013' },
      payments: []
    },

    // More ACTIVE with cheque payments (bounced scenario)
    { inv: { customerId: customers[3].id, invoiceNumber: 'INV-2025-014', invoiceDate: daysAgo(20), salesRepId: employees[1].id, salesType: 'Credit', amount: 55000, paymentDate: daysFromNow(10), totalPayed: 20000, uncollectedPayment: 15000, remainingPayment: 35000, status: 'Active', fsNumber: 'FS-014', crv: 'CRV-014' },
      payments: [
        { amount: 20000, paymentMethod: 'Cash', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, slipNumber: 'SLIP-110', status: 'Collected', receivedDate: daysAgo(15) },
        { amount: 15000, paymentMethod: 'Cheque', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5005', status: 'Uncollected', dueDate: daysFromNow(5), receivedDate: daysAgo(10) },
      ]
    },
    { inv: { customerId: customers[6].id, invoiceNumber: 'INV-2025-015', invoiceDate: daysAgo(40), salesRepId: employees[0].id, salesType: 'Credit', amount: 42000, paymentDate: daysAgo(8), totalPayed: 12000, uncollectedPayment: 0, remainingPayment: 30000, status: 'Active', fsNumber: 'FS-015' },
      payments: [
        { amount: 12000, paymentMethod: 'Cash', bank: `Abyssinia Bank (${bankData[3].accountNumber.slice(-4)})`, slipNumber: 'SLIP-111', status: 'Collected', receivedDate: daysAgo(20) },
        { amount: 8000, paymentMethod: 'Cheque', bank: `Abyssinia Bank (${bankData[3].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5006', status: 'Bounced', dueDate: daysAgo(15), receivedDate: daysAgo(25) },
      ]
    },

    // Recent cash invoices
    { inv: { customerId: customers[2].id, invoiceNumber: 'INV-2025-016', invoiceDate: daysAgo(1), salesRepId: employees[1].id, salesType: 'Cash', amount: 8500, paymentDate: daysFromNow(2), totalPayed: 8500, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-016', crv: 'CRV-016' },
      payments: [
        { amount: 8500, paymentMethod: 'Cash', bank: `Awash Bank (${bankData[0].accountNumber.slice(-4)})`, slipNumber: 'SLIP-112', status: 'Collected', receivedDate: daysAgo(1) },
      ]
    },
    { inv: { customerId: customers[8].id, invoiceNumber: 'INV-2025-017', invoiceDate: daysAgo(1), salesRepId: employees[2].id, salesType: 'Cash', amount: 12000, paymentDate: daysFromNow(2), totalPayed: 12000, uncollectedPayment: 0, remainingPayment: 0, status: 'Paid', fsNumber: 'FS-017' },
      payments: [
        { amount: 12000, paymentMethod: 'Cash', bank: `Commercial Bank of Ethiopia (${bankData[1].accountNumber.slice(-4)})`, slipNumber: 'SLIP-113', status: 'Collected', receivedDate: daysAgo(1) },
      ]
    },

    // Large credit still active
    { inv: { customerId: customers[4].id, invoiceNumber: 'INV-2025-018', invoiceDate: daysAgo(7), salesRepId: employees[2].id, salesType: 'Credit', amount: 350000, paymentDate: daysFromNow(23), totalPayed: 100000, uncollectedPayment: 50000, remainingPayment: 250000, status: 'Active', fsNumber: 'FS-018', crv: 'CRV-018' },
      payments: [
        { amount: 100000, paymentMethod: 'Cash', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, slipNumber: 'SLIP-114', status: 'Collected', receivedDate: daysAgo(5) },
        { amount: 50000, paymentMethod: 'Cheque', bank: `Dashen Bank (${bankData[2].accountNumber.slice(-4)})`, chequeNumber: 'CHQ-5007', status: 'Uncollected', dueDate: daysFromNow(15), receivedDate: daysAgo(3) },
      ]
    },
  ];

  let invoiceCount = 0;
  let paymentCount = 0;

  for (const { inv, payments } of invoicePayments) {
    const invoice = await prisma.invoice.create({ data: inv });
    invoiceCount++;

    for (const pmt of payments) {
      await prisma.payment.create({
        data: {
          ...pmt,
          invoiceId: invoice.id,
        }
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

  console.log(`✅ ${invoiceCount} invoices created`);
  console.log(`✅ ${paymentCount} payments created`);

  // ─── 7. USER ACCOUNT ──────────────────────────────────────────
  const bcrypt = require('bcrypt');
  const hash = await bcrypt.hash('admin123', 10);
  
  const usersToSeed = [
    { username: 'admin', role: 'admin', password: 'admin123' },
    { username: 'manager', role: 'manager', password: 'manager123' },
    { username: 'finance', role: 'finance', password: 'finance123', employeeId: employees[3].id },
    { username: 'store', role: 'store_user', password: 'store123', employeeId: employees[4].id },
    { username: 'salesrep1', role: 'sales_user', password: 'sales123', employeeId: employees[0].id },
    { username: 'customer1', role: 'customer', password: 'customer123', customerId: customers[0].id },
  ];

  for (const u of usersToSeed) {
    const userHash = await bcrypt.hash(u.password, 10);
    await prisma.user.upsert({
      where: { username: u.username },
      update: {
        role: u.role,
        employeeId: u.employeeId || null,
        customerId: u.customerId || null,
      },
      create: {
        username: u.username,
        passwordHash: userHash,
        role: u.role,
        employeeId: u.employeeId || null,
        customerId: u.customerId || null,
      }
    });
  }
  console.log(`✅ ${usersToSeed.length} user accounts seeded successfully`);

  console.log('\n🎉 Database seeding complete!');
}

main()
  .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
