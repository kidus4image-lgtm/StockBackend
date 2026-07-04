/**
 * UNIT TESTS — Forecast calculation logic
 * Type: Unit (no DB)
 * Covers: velocity classification, daysUntilStockout, status (Critical/Warning/Healthy)
 */

// ─── Mirrors inventory-forecast.service.ts logic ─────────────────────────────

const LEAD_TIME_DAYS = 7;

function calcVelocity(totalSold: number, lookbackDays: number): 'Fast' | 'Medium' | 'Slow' | 'Stagnant' {
  if (!totalSold) return 'Stagnant';
  const daily = totalSold / lookbackDays;
  if (daily > 10) return 'Fast';
  if (daily > 3)  return 'Medium';
  if (daily > 0.5) return 'Slow';
  return 'Stagnant';
}

function calcForecast(available: number, totalSold: number, lookbackDays: number, minStock: number) {
  if (!totalSold) {
    const status = available === 0 ? 'Critical' : available <= minStock ? 'Warning' : 'Healthy';
    return { daysUntilStockout: null, dailyConsumption: 0, status };
  }

  const dailyConsumption = totalSold / lookbackDays;
  const daysUntilStockout = Math.ceil(available / dailyConsumption);

  let status: 'Critical' | 'Warning' | 'Healthy' = 'Healthy';
  if (daysUntilStockout <= LEAD_TIME_DAYS) status = 'Critical';
  else if (daysUntilStockout <= LEAD_TIME_DAYS * 2) status = 'Warning';

  return { daysUntilStockout, dailyConsumption: Math.round(dailyConsumption * 100) / 100, status };
}

// ─── Velocity ────────────────────────────────────────────────────────────────

describe('Velocity classification', () => {
  test('Fast: > 10 units/day', () => {
    expect(calcVelocity(330, 30)).toBe('Fast'); // 11/day
  });

  test('Medium: 3–10 units/day', () => {
    expect(calcVelocity(120, 30)).toBe('Medium'); // 4/day
  });

  test('Slow: 0.5–3 units/day', () => {
    expect(calcVelocity(30, 30)).toBe('Slow'); // 1/day
  });

  test('Stagnant: ≤ 0.5 units/day', () => {
    expect(calcVelocity(10, 30)).toBe('Stagnant'); // 0.33/day
  });

  test('Stagnant: zero sales', () => {
    expect(calcVelocity(0, 30)).toBe('Stagnant');
  });
});

// ─── daysUntilStockout ────────────────────────────────────────────────────────

describe('daysUntilStockout', () => {
  test('available / dailyConsumption (rounded up)', () => {
    const { daysUntilStockout } = calcForecast(100, 150, 30, 50); // 5/day → 20 days
    expect(daysUntilStockout).toBe(20);
  });

  test('rounds up partial days', () => {
    const { daysUntilStockout } = calcForecast(11, 150, 30, 50); // 5/day → 2.2 → ceil = 3
    expect(daysUntilStockout).toBe(3);
  });

  test('null when no consumption data', () => {
    const { daysUntilStockout } = calcForecast(100, 0, 30, 50);
    expect(daysUntilStockout).toBeNull();
  });
});

// ─── Status ───────────────────────────────────────────────────────────────────

describe('Forecast status', () => {
  test('Critical: ≤ 7 days remaining', () => {
    // 30 available, 5/day → 6 days
    const { status, daysUntilStockout } = calcForecast(30, 150, 30, 100);
    expect(daysUntilStockout).toBe(6);
    expect(status).toBe('Critical');
  });

  test('Warning: 8–14 days remaining', () => {
    // 50 available, 5/day → 10 days
    const { status, daysUntilStockout } = calcForecast(50, 150, 30, 100);
    expect(daysUntilStockout).toBe(10);
    expect(status).toBe('Warning');
  });

  test('Healthy: > 14 days remaining', () => {
    // 200 available, 5/day → 40 days
    const { status } = calcForecast(200, 150, 30, 100);
    expect(status).toBe('Healthy');
  });

  test('Critical: zero available, no consumption', () => {
    const { status, daysUntilStockout } = calcForecast(0, 0, 30, 100);
    expect(status).toBe('Critical');
    expect(daysUntilStockout).toBeNull();
  });

  test('Warning: low stock, no consumption', () => {
    // available=30, minStock=100, no sales → Warning
    const { status } = calcForecast(30, 0, 30, 100);
    expect(status).toBe('Warning');
  });

  test('Healthy: above minStock, no consumption', () => {
    const { status } = calcForecast(200, 0, 30, 100);
    expect(status).toBe('Healthy');
  });

  test('lookbackDays affects dailyConsumption rate', () => {
    const short = calcForecast(100, 150, 7, 50);   // 21.4/day → Critical
    const long  = calcForecast(100, 150, 90, 50);  // 1.67/day → Healthy
    expect(short.status).toBe('Critical');
    expect(long.status).toBe('Healthy');
  });
});
