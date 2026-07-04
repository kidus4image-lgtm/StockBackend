import { Router } from 'express';
import {
  getStockOnHand,
  getInventoryMovement,
  getLowStock,
  getOutOfStock,
  getReservedStock,
  getGRNReport,
  getInventoryAdjustmentReport,
  getExpiryReport,
  getDailyStockReport
} from '../controllers/inventory-reports.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/expiry', authenticateToken, requirePermission('reports:inventory'), getExpiryReport);
router.get('/stock-on-hand', authenticateToken, requirePermission('reports:inventory'), getStockOnHand);
router.get('/inventory-movement', authenticateToken, requirePermission('reports:inventory'), getInventoryMovement);
router.get('/low-stock', authenticateToken, requirePermission('reports:inventory'), getLowStock);
router.get('/out-of-stock', authenticateToken, requirePermission('reports:inventory'), getOutOfStock);
router.get('/reserved-stock', authenticateToken, requirePermission('reports:inventory'), getReservedStock);
router.get('/grn', authenticateToken, requirePermission('reports:inventory'), getGRNReport);
router.get('/inventory-adjustment', authenticateToken, requirePermission('reports:inventory'), getInventoryAdjustmentReport);
router.get('/daily-stock', authenticateToken, requirePermission('reports:inventory'), getDailyStockReport);

export default router;
