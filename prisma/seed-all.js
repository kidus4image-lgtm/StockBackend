"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const client_1 = require("@prisma/client");
const prisma = new client_1.PrismaClient();
function daysAgo(d) {
    const dt = new Date();
    dt.setDate(dt.getDate() - d);
    dt.setHours(10, 0, 0, 0);
    return dt;
}
function daysFromNow(d) {
    const dt = new Date();
    dt.setDate(dt.getDate() + d);
    dt.setHours(10, 0, 0, 0);
    return dt;
}
function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
}
function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}
async function main() {
    console.log('🌱 Seeding orders & invoices from existing data...\n');
    // ─── 1. CLEANUP ────────────────────────────────────────────────
    console.log('🧹 Cleaning existing orders, invoices, payments...');
    await prisma.orderItemAllocation.deleteMany();
    await prisma.orderItem.deleteMany();
    await prisma.payment.deleteMany();
    await prisma.invoice.deleteMany();
    await prisma.order.deleteMany();
    console.log('✅ Cleaned.');
    // ─── 2. FETCH EXISTING REFERENCE DATA ──────────────────────────
    const customers = await prisma.customer.findMany({ orderBy: { id: 'asc' } });
    const employees = await prisma.employee.findMany({ orderBy: { id: 'asc' } });
    const products = await prisma.product.findMany({ where: { isDeleted: false }, orderBy: { id: 'asc' } });
    const allBatches = await prisma.batch.findMany({ where: { quantity: { gt: 0 } }, orderBy: [{ productId: 'asc' }, { expiryDate: 'asc' }] });
    const banks = await prisma.bank.findMany({ orderBy: { id: 'asc' } });
    const users = await prisma.user.findMany({ orderBy: { id: 'asc' } });
    const salesReps = employees.filter(e => e.departmentId === 1); // Sales dept
    const usernames = users.map(u => u.username);
    console.log(`📦 ${products.length} products, ${allBatches.length} batches`);
    console.log(`👥 ${customers.length} customers, ${employees.length} employees`);
    console.log(`🏦 ${banks.length} banks, ${users.length} users`);
    // ─── 3. BUILD ORDER DEFINITIONS ────────────────────────────────
    const orderDefs = [
        // Completed
        { cIdx: 0, status: 'Completed', salesType: 'Cash', items: [{ pIdx: 0, qty: 10 }, { pIdx: 2, qty: 15 }] },
        { cIdx: 1, status: 'Completed', salesType: 'Credit', items: [{ pIdx: 1, qty: 8 }, { pIdx: 3, qty: 5 }] },
        { cIdx: 2, status: 'Completed', salesType: 'Cash', items: [{ pIdx: 4, qty: 30 }, { pIdx: 5, qty: 20 }] },
        { cIdx: 3, status: 'Completed', salesType: 'Credit', items: [{ pIdx: 6, qty: 12 }, { pIdx: 7, qty: 8 }, { pIdx: 8, qty: 4 }] },
        { cIdx: 4, status: 'Completed', salesType: 'Cash', items: [{ pIdx: 9, qty: 25 }, { pIdx: 10, qty: 10 }] },
        { cIdx: 5, status: 'Completed', salesType: 'Credit', items: [{ pIdx: 0, qty: 20 }, { pIdx: 2, qty: 30 }, { pIdx: 4, qty: 15 }] },
        { cIdx: 6, status: 'Completed', salesType: 'Cash', items: [{ pIdx: 1, qty: 50 }, { pIdx: 3, qty: 25 }] },
        { cIdx: 7, status: 'Completed', salesType: 'Credit', items: [{ pIdx: 5, qty: 10 }, { pIdx: 6, qty: 20 }] },
        // Store Confirmed
        { cIdx: 8, status: 'Store_Confirmed', salesType: 'Credit', items: [{ pIdx: 7, qty: 40 }, { pIdx: 8, qty: 15 }] },
        { cIdx: 9, status: 'Store_Confirmed', salesType: 'Cash', items: [{ pIdx: 9, qty: 60 }, { pIdx: 10, qty: 30 }] },
        { cIdx: 0, status: 'Store_Confirmed', salesType: 'Credit', items: [{ pIdx: 0, qty: 15 }, { pIdx: 1, qty: 10 }, { pIdx: 2, qty: 20 }] },
        // Finance Approved
        { cIdx: 1, status: 'Finance_Approved', salesType: 'Credit', items: [{ pIdx: 3, qty: 25 }, { pIdx: 4, qty: 18 }] },
        { cIdx: 2, status: 'Finance_Approved', salesType: 'Credit', items: [{ pIdx: 5, qty: 35 }, { pIdx: 6, qty: 12 }, { pIdx: 7, qty: 22 }] },
        { cIdx: 3, status: 'Finance_Approved', salesType: 'Cash', items: [{ pIdx: 8, qty: 100 }, { pIdx: 9, qty: 50 }] },
        // Manager Approved
        { cIdx: 4, status: 'Manager_Approved', salesType: 'Cash', items: [{ pIdx: 10, qty: 20 }, { pIdx: 0, qty: 15 }] },
        { cIdx: 5, status: 'Manager_Approved', salesType: 'Credit', items: [{ pIdx: 1, qty: 10 }, { pIdx: 2, qty: 8 }, { pIdx: 3, qty: 12 }] },
        // Pending
        { cIdx: 6, status: 'Pending', salesType: 'Cash', items: [{ pIdx: 4, qty: 45 }, { pIdx: 5, qty: 30 }] },
        { cIdx: 7, status: 'Pending', salesType: 'Credit', items: [{ pIdx: 6, qty: 15 }, { pIdx: 7, qty: 20 }, { pIdx: 8, qty: 10 }] },
        { cIdx: 8, status: 'Pending', salesType: 'Cash', items: [{ pIdx: 9, qty: 80 }, { pIdx: 10, qty: 40 }] },
        { cIdx: 9, status: 'Pending', salesType: 'Credit', items: [{ pIdx: 0, qty: 12 }, { pIdx: 1, qty: 8 }] },
        { cIdx: 10, status: 'Pending', salesType: 'Cash', items: [{ pIdx: 2, qty: 25 }, { pIdx: 3, qty: 15 }, { pIdx: 4, qty: 20 }] },
        { cIdx: 11, status: 'Pending', salesType: 'Credit', items: [{ pIdx: 5, qty: 30 }, { pIdx: 6, qty: 10 }] },
        // Rejected
        { cIdx: 0, status: 'Rejected', salesType: 'Credit', items: [{ pIdx: 7, qty: 200 }, { pIdx: 8, qty: 50 }] },
        { cIdx: 3, status: 'Rejected', salesType: 'Cash', items: [{ pIdx: 9, qty: 5 }, { pIdx: 10, qty: 3 }] },
        { cIdx: 6, status: 'Rejected', salesType: 'Credit', items: [{ pIdx: 0, qty: 100 }, { pIdx: 1, qty: 75 }] },
    ];
    // ─── 4. CREATE ORDERS ──────────────────────────────────────────
    let orderCount = 0;
    let itemCount = 0;
    let allocCount = 0;
    const createdOrders = [];
    for (const def of orderDefs) {
        const customer = customers[def.cIdx % customers.length];
        const orderNumber = `ORD-${String(orderCount + 1).padStart(4, '0')}`;
        let totalAmount = 0;
        const lineItems = [];
        for (const it of def.items) {
            const product = products[it.pIdx % products.length];
            if (!product)
                continue;
            totalAmount += product.price * it.qty;
            lineItems.push({ product, qty: it.qty, price: product.price });
        }
        if (lineItems.length === 0)
            continue;
        const age = randInt(1, 60);
        const createdAt = daysAgo(age);
        const createdBy = pick(usernames);
        const financeApprovedBy = ['Finance_Approved', 'Manager_Approved', 'Store_Confirmed', 'Completed'].includes(def.status) ? 'finance' : null;
        const managerApprovedBy = ['Manager_Approved', 'Store_Confirmed', 'Completed'].includes(def.status) ? 'manager' : null;
        const storeConfirmedBy = ['Store_Confirmed', 'Completed'].includes(def.status) ? 'store' : null;
        const cashierConfirmedBy = def.status === 'Completed' ? 'admin' : null;
        const rejectedBy = def.status === 'Rejected' ? pick(['manager', 'admin']) : null;
        const order = await prisma.order.create({
            data: {
                orderNumber,
                customerId: customer.id,
                status: def.status,
                salesType: def.salesType,
                totalAmount: +totalAmount.toFixed(2),
                createdBy,
                ...(financeApprovedBy ? { financeApprovedBy } : {}),
                ...(managerApprovedBy ? { managerApprovedBy, managerApprovedAt: createdAt } : {}),
                ...(storeConfirmedBy ? { storeConfirmedBy } : {}),
                ...(cashierConfirmedBy ? { cashierConfirmedBy } : {}),
                ...(rejectedBy ? { rejectedBy, rejectReason: 'Insufficient documentation' } : {}),
                createdAt,
                updatedAt: createdAt,
            },
        });
        createdOrders.push(order);
        orderCount++;
        for (const li of lineItems) {
            const orderItem = await prisma.orderItem.create({
                data: {
                    orderId: order.id,
                    productId: li.product.id,
                    quantity: li.qty,
                    price: li.price,
                },
            });
            itemCount++;
            const batches = allBatches.filter(b => b.productId === li.product.id);
            let remaining = li.qty;
            for (const batch of batches) {
                if (remaining <= 0)
                    break;
                const allocQty = Math.min(remaining, batch.quantity);
                if (allocQty <= 0)
                    continue;
                await prisma.orderItemAllocation.create({
                    data: { orderItemId: orderItem.id, batchId: batch.id, quantity: allocQty },
                });
                allocCount++;
                remaining -= allocQty;
            }
        }
        if (orderCount % 5 === 0) {
            console.log(`   ${orderNumber} | ${customer.customerName} | ${def.status}`);
        }
    }
    console.log(`✅ ${orderCount} orders, ${itemCount} items, ${allocCount} allocations`);
    // ─── 5. BUILD INVOICE DEFINITIONS ──────────────────────────────
    const completed = createdOrders.filter(o => o.status === 'Completed');
    const completedIds = completed.map(o => o.id);
    const invoiceDefs = [];
    // Helper to create invoice definitions
    let invNum = 1;
    function addInv(cIdx, srIdx, type, amt, st, invDays, payDays, tPayed, uncol, rem, pmts, linkOrder) {
        const invDate = daysAgo(invDays);
        const payDate = daysAgo(payDays);
        const orderId = linkOrder && completedIds.length > 0 ? pick(completedIds) : undefined;
        invoiceDefs.push({
            cIdx, salesRepIdx: srIdx % employees.length, salesType: type, amount: amt,
            status: st, invoiceDate: invDate, paymentDate: payDate,
            totalPayed: tPayed, uncollectedPayment: uncol, remainingPayment: rem,
            orderId,
            payments: pmts.map(p => ({
                amount: p.amt,
                method: p.method,
                status: p.st,
                ...(p.dueDays !== undefined ? { dueDate: daysAgo(p.dueDays) } : {}),
                receivedDate: daysAgo(p.recDays),
            })),
        });
        invNum++;
    }
    // Paid invoices
    addInv(0, 0, 'Credit', 85000, 'Paid', 90, 60, 85000, 0, 0, [
        { amt: 50000, method: 'Cash', st: 'Collected', recDays: 70 },
        { amt: 35000, method: 'Cheque', st: 'Collected', dueDays: 62, recDays: 65 },
    ], true);
    addInv(1, 0, 'Cash', 32000, 'Paid', 75, 72, 32000, 0, 0, [
        { amt: 32000, method: 'Cash', st: 'Collected', recDays: 72 },
    ]);
    addInv(2, 1, 'Credit', 120000, 'Paid', 60, 30, 120000, 0, 0, [
        { amt: 80000, method: 'Cash', st: 'Collected', recDays: 45 },
        { amt: 40000, method: 'Cheque', st: 'Collected', dueDays: 32, recDays: 35 },
    ], true);
    addInv(3, 1, 'Credit', 55000, 'Paid', 50, 20, 55000, 0, 0, [
        { amt: 30000, method: 'Cash', st: 'Collected', recDays: 35 },
        { amt: 25000, method: 'Cash', st: 'Collected', recDays: 22 },
    ]);
    addInv(5, 2, 'Cash', 18000, 'Paid', 40, 37, 18000, 0, 0, [
        { amt: 18000, method: 'Cash', st: 'Collected', recDays: 37 },
    ], true);
    addInv(7, 1, 'Credit', 95000, 'Paid', 110, 80, 95000, 0, 0, [
        { amt: 60000, method: 'Cheque', st: 'Collected', dueDays: 85, recDays: 90 },
        { amt: 35000, method: 'Cash', st: 'Collected', recDays: 82 },
    ]);
    addInv(8, 2, 'Cash', 22000, 'Paid', 30, 27, 22000, 0, 0, [
        { amt: 22000, method: 'Cash', st: 'Collected', recDays: 27 },
    ], true);
    addInv(10, 1, 'Credit', 68000, 'Paid', 45, 15, 68000, 0, 0, [
        { amt: 68000, method: 'Cheque', st: 'Collected', dueDays: 18, recDays: 20 },
    ]);
    // Active - current (not yet due)
    addInv(0, 0, 'Credit', 75000, 'Active', 5, -25, 20000, 0, 55000, [
        { amt: 20000, method: 'Cash', st: 'Collected', recDays: 3 },
    ], true);
    addInv(2, 1, 'Credit', 45000, 'Active', 2, -28, 0, 0, 45000, []);
    addInv(4, 2, 'Credit', 200000, 'Active', 8, -22, 60000, 30000, 140000, [
        { amt: 60000, method: 'Cash', st: 'Collected', recDays: 5 },
        { amt: 30000, method: 'Cheque', st: 'Uncollected', dueDays: -15, recDays: 4 },
    ]);
    addInv(6, 0, 'Cash', 15000, 'Paid', 1, -2, 15000, 0, 0, [
        { amt: 15000, method: 'Cash', st: 'Collected', recDays: 1 },
    ], true);
    // Active - overdue (due date passed within 7 days)
    addInv(1, 0, 'Credit', 48000, 'Active', 38, 5, 10000, 0, 38000, [
        { amt: 10000, method: 'Cash', st: 'Collected', recDays: 20 },
    ]);
    addInv(3, 1, 'Credit', 72000, 'Active', 33, 2, 25000, 10000, 47000, [
        { amt: 15000, method: 'Cash', st: 'Collected', recDays: 25 },
        { amt: 10000, method: 'Cheque', st: 'Uncollected', dueDays: 5, recDays: 20 },
        { amt: 10000, method: 'Cash', st: 'Collected', recDays: 15 },
    ], true);
    addInv(9, 0, 'Credit', 55000, 'Active', 35, 3, 0, 0, 55000, []);
    // Active - critical (due date passed >7 days)
    addInv(5, 2, 'Credit', 90000, 'Active', 55, 18, 20000, 0, 70000, [
        { amt: 20000, method: 'Cash', st: 'Collected', recDays: 40 },
    ]);
    addInv(7, 1, 'Credit', 140000, 'Active', 65, 25, 40000, 20000, 100000, [
        { amt: 40000, method: 'Cash', st: 'Collected', recDays: 45 },
        { amt: 20000, method: 'Cheque', st: 'Uncollected', dueDays: 22, recDays: 42 },
    ], true);
    addInv(11, 2, 'Credit', 62000, 'Active', 50, 12, 0, 0, 62000, []);
    // Void
    addInv(4, 2, 'Credit', 25000, 'Void', 20, 5, 0, 0, 0, []);
    addInv(9, 0, 'Cash', 8500, 'Void', 15, 12, 0, 0, 0, []);
    // Bounced cheque scenario
    addInv(10, 1, 'Credit', 88000, 'Active', 42, 9, 25000, 0, 63000, [
        { amt: 25000, method: 'Cash', st: 'Collected', recDays: 25 },
        { amt: 18000, method: 'Cheque', st: 'Bounced', dueDays: 15, recDays: 22 },
    ]);
    // ─── 6. CREATE INVOICES & PAYMENTS ────────────────────────────
    let invoiceCount = 0;
    let paymentCount = 0;
    for (const def of invoiceDefs) {
        const customer = customers[def.cIdx % customers.length];
        const invNumber = `INV-2025-${String(invoiceCount + 100).padStart(3, '0')}`;
        const invoice = await prisma.invoice.create({
            data: {
                customerId: customer.id,
                invoiceNumber: invNumber,
                invoiceDate: def.invoiceDate,
                salesRepId: employees[def.salesRepIdx].id,
                salesType: def.salesType,
                amount: def.amount,
                paymentDate: def.paymentDate,
                totalPayed: def.totalPayed,
                uncollectedPayment: def.uncollectedPayment,
                remainingPayment: def.remainingPayment,
                status: def.status,
                orderId: def.orderId ?? null,
                fsNumber: `FS-${invNumber.replace('INV-', '')}`,
                crv: def.status === 'Paid' ? `CRV-${invNumber.replace('INV-', '')}` : null,
            },
        });
        invoiceCount++;
        for (const pmt of def.payments) {
            const bank = pick(banks);
            const pmtData = {
                amount: pmt.amount,
                paymentMethod: pmt.method,
                bank: `${bank.bankName} (${bank.accountNumber.slice(-4)})`,
                status: pmt.status,
                receivedDate: pmt.receivedDate,
                invoiceId: invoice.id,
            };
            if (pmt.method === 'Cheque') {
                pmtData.chequeNumber = `CHQ-${String(paymentCount + 1000).padStart(4, '0')}`;
            }
            else {
                pmtData.slipNumber = `SLIP-${String(paymentCount + 1000).padStart(4, '0')}`;
            }
            if (pmt.dueDate)
                pmtData.dueDate = pmt.dueDate;
            await prisma.payment.create({ data: pmtData });
            paymentCount++;
        }
        // Update customer aggregates
        const collected = def.payments.filter(p => p.status === 'Collected').reduce((s, p) => s + p.amount, 0);
        const uncollected = def.payments.filter(p => p.status === 'Uncollected').reduce((s, p) => s + p.amount, 0);
        const bounced = def.payments.filter(p => p.status === 'Bounced').reduce((s, p) => s + p.amount, 0);
        const cashCollected = def.payments.filter(p => p.method === 'Cash' && p.status === 'Collected').reduce((s, p) => s + p.amount, 0);
        await prisma.customer.update({
            where: { id: customer.id },
            data: {
                totalPurchase: { increment: def.amount },
                totalCredit: def.salesType === 'Credit' ? { increment: def.amount } : undefined,
                totalCash: def.salesType === 'Cash' ? { increment: def.amount } : undefined,
                balance: { increment: def.remainingPayment },
                totalPayed: { increment: collected },
                totalCashPayed: { increment: cashCollected },
                uncollectedCheque: { increment: uncollected },
                bouncedCheques: { increment: bounced },
            },
        });
    }
    console.log(`✅ ${invoiceCount} invoices, ${paymentCount} payments created`);
    console.log('\n🎉 Seeding complete!');
}
main()
    .catch((e) => {
    console.error('❌ Seed error:', e);
    process.exit(1);
})
    .finally(async () => {
    await prisma.$disconnect();
});
//# sourceMappingURL=seed-all.js.map