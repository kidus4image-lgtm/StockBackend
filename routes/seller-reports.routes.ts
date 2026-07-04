import { Router } from 'express';
import {
  getCollectionPerformance,
  getCustomerAging,
  getOrderHistory,
  getCommissionEstimate
} from '../controllers/seller-reports.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/collection-performance', authenticateToken, requirePermission('reports:sales'), getCollectionPerformance);
router.get('/customer-aging', authenticateToken, requirePermission('reports:sales'), getCustomerAging);
router.get('/order-history', authenticateToken, requirePermission('order-history:view'), getOrderHistory);
router.get('/commission-estimate', authenticateToken, requirePermission('reports:sales'), getCommissionEstimate);

export default router;
