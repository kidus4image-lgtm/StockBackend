import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('🧹 Clearing existing order data...');
  await prisma.orderItemAllocation.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();

  // Fetch existing products and customers
  const products = await prisma.product.findMany({ where: { isDeleted: false } });
  const customers = await prisma.customer.findMany();

  if (products.length === 0) {
    console.error('❌ No products found. Run seed.ts first to seed products.');
    process.exit(1);
  }
  if (customers.length === 0) {
    console.error('❌ No customers found. Run seed.js first to seed customers.');
    process.exit(1);
  }

  console.log(`📦 Found ${products.length} products, 👥 ${customers.length} customers`);

  const statuses = ['Pending', 'Finance_Approved', 'Manager_Approved', 'Store_Confirmed', 'Completed', 'Rejected'];
  const salesTypes = ['Cash', 'Credit'];
  const usernames = ['admin', 'manager', 'finance', 'store_user', 'salesrep1'];

  const orders = [
    // ── Completed Orders ──
    { customerIdx: 0, status: 'Completed', salesType: 'Cash', items: [
      { productSku: 'BEV-001', qty: 10 }, { productSku: 'FD-002', qty: 20 }, { productSku: 'PC-003', qty: 15 },
    ]},
    { customerIdx: 1, status: 'Completed', salesType: 'Credit', items: [
      { productSku: 'FD-005', qty: 5 }, { productSku: 'FD-006', qty: 8 }, { productSku: 'CL-003', qty: 3 },
    ]},
    { customerIdx: 2, status: 'Completed', salesType: 'Cash', items: [
      { productSku: 'BEV-003', qty: 50 }, { productSku: 'BEV-004', qty: 30 },
    ]},
    { customerIdx: 3, status: 'Completed', salesType: 'Credit', items: [
      { productSku: 'PH-001', qty: 100 }, { productSku: 'PH-004', qty: 20 }, { productSku: 'PC-001', qty: 10 },
    ]},
    { customerIdx: 4, status: 'Completed', salesType: 'Cash', items: [
      { productSku: 'ST-003', qty: 25 }, { productSku: 'ST-001', qty: 30 }, { productSku: 'ST-002', qty: 100 },
    ]},

    // ── Store Confirmed (awaiting cashier) ──
    { customerIdx: 5, status: 'Store_Confirmed', salesType: 'Credit', items: [
      { productSku: 'FD-001', qty: 12 }, { productSku: 'DR-001', qty: 20 }, { productSku: 'DR-002', qty: 15 },
    ]},
    { customerIdx: 6, status: 'Store_Confirmed', salesType: 'Cash', items: [
      { productSku: 'HW-002', qty: 30 }, { productSku: 'HW-003', qty: 5 },
    ]},

    // ── Finance Approved (awaiting manager) ──
    { customerIdx: 7, status: 'Finance_Approved', salesType: 'Credit', items: [
      { productSku: 'FD-005', qty: 10 }, { productSku: 'FD-007', qty: 15 }, { productSku: 'FD-008', qty: 20 },
    ]},
    { customerIdx: 8, status: 'Finance_Approved', salesType: 'Credit', items: [
      { productSku: 'CL-001', qty: 24 }, { productSku: 'CL-002', qty: 18 }, { productSku: 'CL-004', qty: 30 },
    ]},

    // ── Manager Approved (awaiting store) ──
    { customerIdx: 11, status: 'Manager_Approved', salesType: 'Cash', items: [
      { productSku: 'BEV-001', qty: 10 }, { productSku: 'FD-002', qty: 20 },
    ]},

    // ── Pending (just created) ──
    { customerIdx: 9, status: 'Pending', salesType: 'Cash', items: [
      { productSku: 'BEV-002', qty: 40 }, { productSku: 'BEV-005', qty: 10 },
    ]},
    { customerIdx: 10, status: 'Pending', salesType: 'Credit', items: [
      { productSku: 'PC-002', qty: 15 }, { productSku: 'PC-004', qty: 12 }, { productSku: 'PC-005', qty: 25 },
    ]},
    { customerIdx: 0, status: 'Pending', salesType: 'Cash', items: [
      { productSku: 'FD-003', qty: 100 }, { productSku: 'FD-004', qty: 20 },
    ]},

    // ── Rejected ──
    { customerIdx: 11, status: 'Rejected', salesType: 'Credit', items: [
      { productSku: 'HW-001', qty: 50 }, { productSku: 'HW-004', qty: 200 },
    ]},

    // ── More Completed (variety) ──
    { customerIdx: 1, status: 'Completed', salesType: 'Cash', items: [
      { productSku: 'DR-003', qty: 10 }, { productSku: 'DR-004', qty: 8 },
    ]},
    { customerIdx: 3, status: 'Completed', salesType: 'Credit', items: [
      { productSku: 'PH-002', qty: 15 }, { productSku: 'PH-003', qty: 30 },
    ]},
    { customerIdx: 5, status: 'Completed', salesType: 'Cash', items: [
      { productSku: 'BEV-001', qty: 20 }, { productSku: 'BEV-003', qty: 40 },
    ]},

    // ── More Pending ──
    { customerIdx: 2, status: 'Pending', salesType: 'Credit', items: [
      { productSku: 'ST-004', qty: 50 }, { productSku: 'ST-005', qty: 40 },
    ]},
    { customerIdx: 7, status: 'Pending', salesType: 'Cash', items: [
      { productSku: 'CL-005', qty: 30 },
    ]},

    // ── More Finance Approved ──
    { customerIdx: 4, status: 'Finance_Approved', salesType: 'Credit', items: [
      { productSku: 'FD-002', qty: 48 }, { productSku: 'FD-006', qty: 3 }, { productSku: 'FD-008', qty: 25 },
    ]},
  ];

  let orderCounter = 1;

  for (const orderData of orders) {
    const customer = customers[orderData.customerIdx % customers.length];
    const orderNumber = `ORD-${String(orderCounter).padStart(4, '0')}`;
    orderCounter++;

    // Calculate total from products
    let totalAmount = 0;
    const itemsData: { product: typeof products[0]; qty: number; price: number }[] = [];

    for (const item of orderData.items) {
      const product = products.find(p => p.sku === item.productSku);
      if (!product) {
        console.warn(`⚠️  Product ${item.productSku} not found, skipping`);
        continue;
      }
      const price = product.price;
      totalAmount += price * item.qty;
      itemsData.push({ product, qty: item.qty, price });
    }

    if (itemsData.length === 0) continue;

    // Stagger creation dates over last 30 days
    const daysAgo = Math.floor(Math.random() * 30);
    const createdAt = new Date();
    createdAt.setDate(createdAt.getDate() - daysAgo);
    createdAt.setHours(Math.floor(Math.random() * 12) + 8, Math.floor(Math.random() * 60));

    const createdBy = usernames[Math.floor(Math.random() * usernames.length)];
    const financeApprovedBy = ['Finance_Approved', 'Manager_Approved', 'Store_Confirmed', 'Completed'].includes(orderData.status)
      ? 'finance' : null;
    const managerApprovedBy = ['Manager_Approved', 'Store_Confirmed', 'Completed'].includes(orderData.status)
      ? 'manager' : null;
    const storeConfirmedBy = ['Store_Confirmed', 'Completed'].includes(orderData.status)
      ? 'store_user' : null;
    const cashierConfirmedBy = orderData.status === 'Completed'
      ? 'admin' : null;

    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerId: customer.id,
        status: orderData.status,
        salesType: orderData.salesType,
        totalAmount: +totalAmount.toFixed(2),
        createdBy,
        financeApprovedBy,
        managerApprovedBy,
        storeConfirmedBy,
        cashierConfirmedBy,
        createdAt,
        updatedAt: createdAt,
      },
    });

    // Create order items
    for (const item of itemsData) {
      const orderItem = await prisma.orderItem.create({
        data: {
          orderId: order.id,
          productId: item.product.id,
          quantity: item.qty,
          price: item.price,
        },
      });

      // Create allocations from batches
      const batches = await prisma.batch.findMany({
        where: { productId: item.product.id, quantity: { gt: 0 } },
        orderBy: { expiryDate: 'asc' },
      });

      let remaining = item.qty;
      for (const batch of batches) {
        if (remaining <= 0) break;
        const allocQty = Math.min(remaining, batch.quantity);
        await prisma.orderItemAllocation.create({
          data: {
            orderItemId: orderItem.id,
            batchId: batch.id,
            quantity: allocQty,
          },
        });
        remaining -= allocQty;
      }
    }

    console.log(`✅ ${orderNumber} | ${customer.customerName} | ${orderData.status} | ${orderData.salesType} | $${totalAmount.toFixed(2)} | ${itemsData.length} items`);
  }

  console.log(`\n🎉 Seeded ${orders.length} orders with items and allocations`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
