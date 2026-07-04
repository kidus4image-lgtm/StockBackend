import { Router } from 'express';
import { exportInvoices, exportOrders, exportPurchaseOrders, exportStockOnHand } from '../controllers/export.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/invoices', authenticateToken, requirePermission('invoices:view'), exportInvoices);
router.get('/orders', authenticateToken, requirePermission('reports:view'), exportOrders);
router.get('/purchase-orders', authenticateToken, requirePermission('reports:view'), exportPurchaseOrders);
router.get('/stock-on-hand', authenticateToken, requirePermission('reports:inventory'), exportStockOnHand);

export default router;
