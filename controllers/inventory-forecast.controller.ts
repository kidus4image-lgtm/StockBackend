import { Response } from 'express';
import { AuthenticatedRequest } from '../middleware/request';
import { getInventoryForecast, getFastMovingItems, getSlowMovingItems } from '../services/inventory-forecast.service';

export async function getStockForecast(req: AuthenticatedRequest, res: Response) {
  try {
    const { lookbackDays = '30' } = req.query;
    const days = Math.min(Math.max(parseInt(lookbackDays as string), 7), 90);

    const forecast = await getInventoryForecast(days);

    const summary = {
      totalProducts: forecast.length,
      criticalCount: forecast.filter(f => f.status === 'Critical').length,
      warningCount: forecast.filter(f => f.status === 'Warning').length,
      fastMovingCount: forecast.filter(f => f.velocity === 'Fast').length,
      slowMovingCount: forecast.filter(f => f.velocity === 'Stagnant').length,
      immediatePriorities: forecast
        .filter(f => f.status === 'Critical')
        .map(f => ({ productId: f.productId, productName: f.productName, daysUntilStockout: f.daysUntilStockout }))
    };

    res.json({ forecast, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to generate stock forecast' });
  }
}

export async function getFastMoving(req: AuthenticatedRequest, res: Response) {
  try {
    const { limit = '20' } = req.query;
    const take = Math.min(Math.max(parseInt(limit as string), 5), 100);

    const items = await getFastMovingItems(take);

    const summary = {
      count: items.length,
      totalUnits: items.reduce((s, i) => s + i.total_qty_30d, 0),
      avgPerItem: items.length > 0 ? Math.round(items.reduce((s, i) => s + i.total_qty_30d, 0) / items.length) : 0
    };

    res.json({ items, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch fast-moving items' });
  }
}

export async function getSlowMoving(req: AuthenticatedRequest, res: Response) {
  try {
    const { limit = '20' } = req.query;
    const take = Math.min(Math.max(parseInt(limit as string), 5), 100);

    const items = await getSlowMovingItems(take);

    const summary = {
      count: items.length,
      totalUnitsHeldUp: items.reduce((s, i) => s + i.total_on_hand, 0),
      avgDaysSinceSale: items.length > 0
        ? Math.round(items.reduce((s, i) => s + (i.days_since_last_movement || 0), 0) / items.length)
        : 0
    };

    res.json({ items, summary });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch slow-moving items' });
  }
}
