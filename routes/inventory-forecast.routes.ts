import { Router } from 'express';
import {
  getStockForecast,
  getFastMoving,
  getSlowMoving
} from '../controllers/inventory-forecast.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/stock-forecast', authenticateToken, requirePermission('reports:inventory'), getStockForecast);
router.get('/fast-moving', authenticateToken, requirePermission('reports:inventory'), getFastMoving);
router.get('/slow-moving', authenticateToken, requirePermission('reports:inventory'), getSlowMoving);

export default router;
