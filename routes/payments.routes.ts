import { Router } from 'express';
import { getAll, getById, create, bulkCreate, deposit, clear, bounce, update, reactivate, voidPaymentController, voidBulkPaymentController, remove, applyCredit, getVoidPreview } from '../controllers/payments.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('payments:view'), getAll);
router.get('/:id', authenticateToken, requirePermission('payments:view'), getById);
router.put('/:id', authenticateToken, requirePermission('payments:create'), update);
router.post('/invoice/:invoiceId', authenticateToken, requirePermission('payments:create'), create);
router.post('/invoice/:invoiceId/apply-credit', authenticateToken, requirePermission('payments:create'), applyCredit);
router.post('/customer/:customerId/bulk', authenticateToken, requirePermission('payments:create'), bulkCreate);
router.put('/:id/deposit', authenticateToken, requirePermission('payments:clear'), deposit);
router.put('/:id/clear', authenticateToken, requirePermission('payments:clear'), clear);
router.put('/:id/bounce', authenticateToken, requirePermission('payments:bounce'), bounce);
router.put('/:id/reactivate', authenticateToken, requirePermission('payments:delete'), reactivate);
router.put('/:id/void', authenticateToken, requirePermission('payments:delete'), voidPaymentController);
router.put('/bulk/:bulkPaymentId/void', authenticateToken, requirePermission('payments:delete'), voidBulkPaymentController);
router.delete('/:id', authenticateToken, requirePermission('payments:delete'), remove);

export default router;
