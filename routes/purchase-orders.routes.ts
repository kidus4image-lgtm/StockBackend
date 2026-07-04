import { Router } from 'express';
import {
  getPurchaseOrders,
  getPurchaseOrderById,
  createPurchaseOrder,
  updatePurchaseOrder,
  submitPurchaseOrder,
  approvePurchaseOrder,
  rejectPurchaseOrder,
  sendPurchaseOrder,
  cancelPurchaseOrder
} from '../controllers/purchase-orders.controller';
import { authenticateToken, requirePermission, requireRole } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('purchase_orders:view'), getPurchaseOrders);
router.get('/:id', authenticateToken, requirePermission('purchase_orders:view'), getPurchaseOrderById);
router.post('/', authenticateToken, requirePermission('purchase_orders:manage'), createPurchaseOrder);
router.put('/:id', authenticateToken, requirePermission('purchase_orders:manage'), updatePurchaseOrder);
router.put('/:id/submit', authenticateToken, requirePermission('purchase_orders:manage'), submitPurchaseOrder);
router.put('/:id/approve', authenticateToken, requireRole('manager'), approvePurchaseOrder);
router.put('/:id/reject', authenticateToken, requireRole('manager'), rejectPurchaseOrder);
router.put('/:id/send', authenticateToken, requirePermission('purchase_orders:approve'), sendPurchaseOrder);
router.put('/:id/cancel', authenticateToken, requirePermission('purchase_orders:approve'), cancelPurchaseOrder);

export default router;
