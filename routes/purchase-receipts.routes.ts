import { Router } from 'express';
import { getPurchaseReceipts, getPurchaseReceiptById, createPurchaseReceipt, updatePurchaseReceipt, voidPurchaseReceipt, reactivatePurchaseReceipt } from '../controllers/purchase-receipts.controller';
import { authenticateToken, requirePermission, requireRole } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('purchase_receipts:view'), getPurchaseReceipts);
router.get('/:id', authenticateToken, requirePermission('purchase_receipts:view'), getPurchaseReceiptById);
router.post('/', authenticateToken, requirePermission('purchase_receipts:manage'), createPurchaseReceipt);
router.put('/:id', authenticateToken, requirePermission('purchase_receipts:manage'), updatePurchaseReceipt);
router.put('/:id/void', authenticateToken, requireRole('manager'), voidPurchaseReceipt);
router.put('/:id/reactivate', authenticateToken, requireRole('manager'), reactivatePurchaseReceipt);

export default router;