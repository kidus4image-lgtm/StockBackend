import { Router } from 'express';
import { getAll, getOrderById, create, update, managerApprove, approve, customerConfirm, confirm, confirmWithInvoice, storeConfirm, rejectOrder, getDashboardStats } from '../controllers/orders.controller';
import { authenticateToken, requirePermission, requireRole } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('orders:view'), getAll);
router.get('/dashboard-stats', authenticateToken, requirePermission('orders:view'), getDashboardStats);
router.get('/:id', authenticateToken, requirePermission('orders:view'), getOrderById);
router.post('/', authenticateToken, requirePermission('orders:manage'), create);
router.put('/:id', authenticateToken, requirePermission('orders:manage'), update);
router.put('/:id/customer-confirm', authenticateToken, requirePermission('orders:manage'), customerConfirm);
router.put('/:id/manager-approve', authenticateToken, requireRole('manager'), managerApprove);
router.put('/:id/approve', authenticateToken, requireRole('finance'), approve);
router.put('/:id/confirm', authenticateToken, requireRole('cashier'), confirm);
router.put('/:id/confirm-with-invoice', authenticateToken, requireRole('cashier'), confirmWithInvoice);
router.put('/:id/store-confirm', authenticateToken, requireRole('store_user'), storeConfirm);
router.put('/:id/reject', authenticateToken, requirePermission('orders:approve'), rejectOrder);

export default router;
