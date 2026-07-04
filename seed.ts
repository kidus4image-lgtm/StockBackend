import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Clear existing data in correct order (FK constraints)
  await prisma.purchaseReceiptItem.deleteMany();
  await prisma.purchaseReceipt.deleteMany();
  await prisma.purchaseOrderItem.deleteMany();
  await prisma.purchaseOrder.deleteMany();
  await prisma.supplier.deleteMany();
  await prisma.orderItemAllocation.deleteMany();
  await prisma.orderItem.deleteMany();
  await prisma.order.deleteMany();
  await prisma.inventoryAdjustment.deleteMany();
  await prisma.batch.deleteMany();
  await prisma.product.deleteMany();

  // Seed Suppliers
  const suppliers = [
    { name: 'ABC Distributors', contactPerson: 'John Smith', phone: '+251-11-123-4567', email: 'john@abc-dist.com', address: 'Bole Road, Addis Ababa', tinNumber: '0001234567' },
    { name: 'XYZ Wholesale', contactPerson: 'Maria Garcia', phone: '+251-11-987-6543', email: 'maria@xyz-wholesale.com', address: 'Merkato, Addis Ababa', tinNumber: '0007654321' },
    { name: 'Global Importers Ltd', contactPerson: 'Ahmed Hassan', phone: '+251-11-555-0123', email: 'ahmed@global-import.com', address: 'Kazanchis, Addis Ababa', tinNumber: '0005550123' },
    { name: 'Fresh Foods Supply', contactPerson: 'Fatima Ali', phone: '+251-11-777-8888', email: 'fatima@freshfoods.com', address: 'Kirkos, Addis Ababa', tinNumber: '0007778888' },
    { name: 'Health & Beauty Co', contactPerson: 'Samuel Tesfaye', phone: '+251-11-333-4444', email: 'samuel@healthbeauty.com', address: 'Piassa, Addis Ababa', tinNumber: '0003334444' },
  ];

  for (const s of suppliers) {
    await prisma.supplier.create({ data: s });
  }

  console.log('✅ Seeded 5 suppliers');

  const products = [
    // ── Beverages ──
    { name: 'Apple Juice 1L', sku: 'BEV-001', description: 'Fresh apple juice 1L bottle', price: 45.00, minStock: 10, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },
    { name: 'Orange Juice 500ml', sku: 'BEV-002', description: 'Natural orange juice 500ml', price: 35.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 24 },
    { name: 'Mineral Water 1.5L', sku: 'BEV-003', description: 'Pure mineral water 1.5L', price: 18.00, minStock: 20, purchaseUnit: 'Pack', sellingUnit: 'Bottle', conversionFactor: 6 },
    { name: 'Cola Soft Drink 330ml', sku: 'BEV-004', description: 'Carbonated cola drink', price: 12.00, minStock: 30, purchaseUnit: 'Crate', sellingUnit: 'Can', conversionFactor: 24 },
    { name: 'Green Tea Pack', sku: 'BEV-005', description: 'Organic green tea bags', price: 85.00, minStock: 8, purchaseUnit: 'Carton', sellingUnit: 'Box', conversionFactor: 10 },

    // ── Food & Snacks ──
    { name: 'Dark Chocolate Bar', sku: 'FD-001', description: 'Premium dark chocolate 100g', price: 55.00, minStock: 20, purchaseUnit: 'Box', sellingUnit: 'Piece', conversionFactor: 24 },
    { name: 'Potato Chips 150g', sku: 'FD-002', description: 'Salted potato chips', price: 25.00, minStock: 25, purchaseUnit: 'Carton', sellingUnit: 'Packet', conversionFactor: 48 },
    { name: 'Instant Noodles', sku: 'FD-003', description: 'Quick cook noodles 75g', price: 8.00, minStock: 50, purchaseUnit: 'Box', sellingUnit: 'Pack', conversionFactor: 40 },
    { name: 'Canned Tuna 185g', sku: 'FD-004', description: 'Tuna in sunflower oil', price: 42.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Can', conversionFactor: 12 },
    { name: 'Cooking Oil 3L', sku: 'FD-005', description: 'Refined sunflower cooking oil', price: 220.00, minStock: 5, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 4 },
    { name: 'Basmati Rice 5kg', sku: 'FD-006', description: 'Premium long grain basmati', price: 350.00, minStock: 10, purchaseUnit: 'Pallet', sellingUnit: 'Bag', conversionFactor: 50 },
    { name: 'Wheat Flour 2kg', sku: 'FD-007', description: 'All purpose wheat flour', price: 65.00, minStock: 12, purchaseUnit: 'Pallet', sellingUnit: 'Bag', conversionFactor: 40 },
    { name: 'Sugar 1kg', sku: 'FD-008', description: 'Refined white sugar', price: 48.00, minStock: 15, purchaseUnit: 'Bag', sellingUnit: 'Pack', conversionFactor: 25 },

    // ── Personal Care ──
    { name: 'Shampoo 400ml', sku: 'PC-001', description: 'Anti-dandruff shampoo', price: 120.00, minStock: 8, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },
    { name: 'Body Lotion 250ml', sku: 'PC-002', description: 'Moisturizing body lotion', price: 95.00, minStock: 10, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },
    { name: 'Toothpaste 150g', sku: 'PC-003', description: 'Fluoride toothpaste', price: 35.00, minStock: 20, purchaseUnit: 'Box', sellingUnit: 'Tube', conversionFactor: 36 },
    { name: 'Hand Soap 500ml', sku: 'PC-004', description: 'Antibacterial liquid hand soap', price: 60.00, minStock: 12, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 8 },
    { name: 'Facial Tissue Box', sku: 'PC-005', description: 'Soft facial tissue 200 sheets', price: 28.00, minStock: 30, purchaseUnit: 'Carton', sellingUnit: 'Box', conversionFactor: 36 },

    // ── Cleaning Supplies ──
    { name: 'Floor Cleaner 1L', sku: 'CL-001', description: 'Multi-surface floor cleaner', price: 55.00, minStock: 10, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },
    { name: 'Dish Soap 750ml', sku: 'CL-002', description: 'Grease-cutting dish soap', price: 40.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },
    { name: 'Laundry Detergent 3kg', sku: 'CL-003', description: 'Powder laundry detergent', price: 180.00, minStock: 8, purchaseUnit: 'Pallet', sellingUnit: 'Bag', conversionFactor: 20 },
    { name: 'Bleach 2L', sku: 'CL-004', description: 'Chlorine bleach solution', price: 30.00, minStock: 12, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 6 },
    { name: 'Trash Bags Roll', sku: 'CL-005', description: 'Heavy duty trash bags 50L', price: 22.00, minStock: 20, purchaseUnit: 'Carton', sellingUnit: 'Roll', conversionFactor: 40 },

    // ── Stationery ──
    { name: 'A5 Lined Notebook', sku: 'ST-001', description: '200 page lined notebook', price: 45.00, minStock: 15, purchaseUnit: 'Pack', sellingUnit: 'Unit', conversionFactor: 10 },
    { name: 'Ballpoint Pen Blue', sku: 'ST-002', description: 'Medium point ballpoint pen', price: 5.00, minStock: 50, purchaseUnit: 'Box', sellingUnit: 'Piece', conversionFactor: 50 },
    { name: 'A4 Copy Paper Ream', sku: 'ST-003', description: '500 sheets 80gsm A4 paper', price: 180.00, minStock: 10, purchaseUnit: 'Carton', sellingUnit: 'Ream', conversionFactor: 5 },
    { name: 'Sticky Notes Pad', sku: 'ST-004', description: '3x3 inch sticky notes 100 sheets', price: 15.00, minStock: 25, purchaseUnit: 'Box', sellingUnit: 'Pad', conversionFactor: 12 },
    { name: 'Permanent Marker Black', sku: 'ST-005', description: 'Waterproof permanent marker', price: 12.00, minStock: 20, purchaseUnit: 'Box', sellingUnit: 'Piece', conversionFactor: 12 },

    // ── Dairy & Refrigerated ──
    { name: 'Fresh Milk 1L', sku: 'DR-001', description: 'Pasteurized whole milk', price: 38.00, minStock: 20, purchaseUnit: 'Crate', sellingUnit: 'Carton', conversionFactor: 12 },
    { name: 'Yogurt 500g', sku: 'DR-002', description: 'Plain natural yogurt', price: 30.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Cup', conversionFactor: 12 },
    { name: 'Butter 250g', sku: 'DR-003', description: 'Unsalted cooking butter', price: 65.00, minStock: 10, purchaseUnit: 'Case', sellingUnit: 'Pack', conversionFactor: 20 },
    { name: 'Cheese Block 500g', sku: 'DR-004', description: 'Cheddar cheese block', price: 120.00, minStock: 8, purchaseUnit: 'Case', sellingUnit: 'Block', conversionFactor: 10 },

    // ── Health & Pharma ──
    { name: 'Paracetamol 500mg', sku: 'PH-001', description: 'Pain relief tablets', price: 15.00, minStock: 30, purchaseUnit: 'Carton', sellingUnit: 'Strip', conversionFactor: 100 },
    { name: 'Vitamin C 1000mg', sku: 'PH-002', description: 'Effervescent vitamin C tablets', price: 85.00, minStock: 12, purchaseUnit: 'Box', sellingUnit: 'Tube', conversionFactor: 12 },
    { name: 'First Aid Bandage', sku: 'PH-003', description: 'Adhesive bandage strips', price: 25.00, minStock: 20, purchaseUnit: 'Case', sellingUnit: 'Box', conversionFactor: 24 },
    { name: 'Hand Sanitizer 500ml', sku: 'PH-004', description: '70% alcohol hand sanitizer', price: 75.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Bottle', conversionFactor: 12 },

    // ── Hardware & Misc ──
    { name: 'AA Batteries', sku: 'HW-001', description: 'Alkaline AA batteries', price: 20.00, minStock: 25, purchaseUnit: 'Carton', sellingUnit: 'Pack', conversionFactor: 48 },
    { name: 'LED Light Bulb 9W', sku: 'HW-002', description: 'Energy saving LED bulb', price: 45.00, minStock: 15, purchaseUnit: 'Case', sellingUnit: 'Piece', conversionFactor: 20 },
    { name: 'Extension Cord 3m', sku: 'HW-003', description: '4-outlet power extension cord', price: 150.00, minStock: 8, purchaseUnit: 'Box', sellingUnit: 'Piece', conversionFactor: 10 },
    { name: 'Dust Mask N95', sku: 'HW-004', description: 'Protective N95 face mask', price: 8.00, minStock: 50, purchaseUnit: 'Carton', sellingUnit: 'Piece', conversionFactor: 200 },
  ];

  // Batch templates for varied stock
  const batchTemplates = [
    { batchNumber: 'BATCH-2025-Q1', purchasePrice: 0, qtyMultiplier: 3 },
    { batchNumber: 'BATCH-2025-Q2', purchasePrice: 0, qtyMultiplier: 5 },
    { batchNumber: 'BATCH-2025-Q3', purchasePrice: 0, qtyMultiplier: 2 },
  ];

  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const created = await prisma.product.create({ data: p });

    // Each product gets 2-3 batches
    const numBatches = (i % 3 === 0) ? 3 : 2;
    for (let b = 0; b < numBatches; b++) {
      const tpl = batchTemplates[b];
      const qty = (i + 1) * tpl.qtyMultiplier + (b + 1) * 2; // varied quantities
      const purchasePrice = +(p.price * 0.6 + b * 5).toFixed(2); // cost ~ 60% of sell price + variance
      const expiryDate = new Date();
      expiryDate.setMonth(expiryDate.getMonth() + 6 + b * 3); // staggered expiry

      await prisma.batch.create({
        data: {
          productId: created.id,
          batchNumber: `${tpl.batchNumber}-${p.sku}`,
          quantity: qty,
          initialQuantity: qty + Math.floor(qty * 0.1), // sold ~10%
          purchasePrice,
          expiryDate,
        },
      });
    }
  }

  console.log('✅ Seeded 40 products with multiple batches');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
