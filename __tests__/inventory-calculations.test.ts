/**
 * UNIT TESTS — Pure stock calculation logic
 * Type: Unit (no DB, no HTTP)
 * Covers: available quantity formula, low-stock flag, out-of-stock classification, expiry bucketing
 */

// ─── helpers that mirror the report controller logic ──────────────────────────

function calcAvailable(batches: { quantity: number; reservedQuantity: number }[]) {
  const total = batches.reduce((s, b) => s + b.quantity, 0);
  const reserved = batches.reduce((s, b) => s + b.reservedQuantity, 0);
  return { total, reserved, available: total - reserved };
}

function isLowStock(available: number, minStock: number) {
  return minStock > 0 && available <= minStock;
}

function isOutOfStock(available: number) {
  return available === 0;
}

function classifyExpiry(expiryDate: Date | null, now: Date) {
  const thirtyDays = 30 * 24 * 60 * 60 * 1000;
  if (!expiryDate) return 'noExpiry';
  if (expiryDate < now) return 'expired';
  if (expiryDate.getTime() - now.getTime() <= thirtyDays) return 'expiringSoon';
  return 'valid';
}

// ─── Stock calculations ────────────────────────────────────────────────────────

describe('Stock calculations', () => {
  test('available = total − reserved', () => {
    const { total, reserved, available } = calcAvailable([
      { quantity: 100, reservedQuantity: 70 },
    ]);
    expect(total).toBe(100);
    expect(reserved).toBe(70);
    expect(available).toBe(30);
  });

  test('sums across multiple batches', () => {
    const { available } = calcAvailable([
      { quantity: 50, reservedQuantity: 20 },
      { quantity: 80, reservedQuantity: 60 },
    ]);
    expect(available).toBe(50); // (50-20) + (80-60)
  });

  test('available is 0 when all stock is reserved', () => {
    const { available } = calcAvailable([{ quantity: 50, reservedQuantity: 50 }]);
    expect(available).toBe(0);
  });

  test('available is 0 when no batches', () => {
    const { available } = calcAvailable([]);
    expect(available).toBe(0);
  });
});

// ─── Low-stock flag ────────────────────────────────────────────────────────────

describe('Low-stock classification', () => {
  test('total < min but zero reserved → Low Stock', () => {
    const { available } = calcAvailable([{ quantity: 80, reservedQuantity: 0 }]);
    expect(isLowStock(available, 100)).toBe(true);
  });

  test('total > min but available < min → Low Stock (bug-fix scenario)', () => {
    // total=150, reserved=80 → available=70 < minStock=100
    const { available } = calcAvailable([{ quantity: 150, reservedQuantity: 80 }]);
    expect(available).toBe(70);
    expect(isLowStock(available, 100)).toBe(true);
  });

  test('total < min but available > min → NOT Low Stock', () => {
    // total=90, reserved=0 → available=90; minStock=100 → this IS low stock
    // (Can't have available > total, so let's test the real meaningful case:
    //  total=200, reserved=50 → available=150 > minStock=100 → OK)
    const { available } = calcAvailable([{ quantity: 200, reservedQuantity: 50 }]);
    expect(isLowStock(available, 100)).toBe(false);
  });

  test('minStock=0 products are never flagged', () => {
    const { available } = calcAvailable([{ quantity: 0, reservedQuantity: 0 }]);
    expect(isLowStock(available, 0)).toBe(false);
  });

  test('exactly at minStock threshold → IS Low Stock', () => {
    const { available } = calcAvailable([{ quantity: 100, reservedQuantity: 0 }]);
    expect(isLowStock(available, 100)).toBe(true); // available <= minStock
  });
});

// ─── Out-of-stock classification (post bug-fix) ────────────────────────────────

describe('Out-of-stock classification', () => {
  test('total=0, reserved=0 → out of stock', () => {
    const { available } = calcAvailable([{ quantity: 0, reservedQuantity: 0 }]);
    expect(isOutOfStock(available)).toBe(true);
  });

  test('total=10, reserved=10 → out of stock (all reserved)', () => {
    const { available } = calcAvailable([{ quantity: 10, reservedQuantity: 10 }]);
    expect(isOutOfStock(available)).toBe(true);
  });

  test('total=10, reserved=5 → NOT out of stock (5 available)', () => {
    const { available } = calcAvailable([{ quantity: 10, reservedQuantity: 5 }]);
    expect(isOutOfStock(available)).toBe(false);
  });

  test('no batches → out of stock', () => {
    const { available } = calcAvailable([]);
    expect(isOutOfStock(available)).toBe(true);
  });
});

// ─── Expiry bucketing ─────────────────────────────────────────────────────────

describe('Expiry bucketing', () => {
  const now = new Date('2026-06-30T00:00:00Z');

  test('null expiryDate → noExpiry', () => {
    expect(classifyExpiry(null, now)).toBe('noExpiry');
  });

  test('date in the past → expired', () => {
    expect(classifyExpiry(new Date('2026-06-01'), now)).toBe('expired');
  });

  test('date within 30 days → expiringSoon', () => {
    expect(classifyExpiry(new Date('2026-07-15'), now)).toBe('expiringSoon');
  });

  test('exactly 30 days from now → expiringSoon (boundary)', () => {
    const exactly30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    expect(classifyExpiry(exactly30, now)).toBe('expiringSoon');
  });

  test('date more than 30 days away → valid', () => {
    expect(classifyExpiry(new Date('2026-12-31'), now)).toBe('valid');
  });
});
