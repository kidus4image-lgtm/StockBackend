import { Router } from 'express';
import { getAll, getById, create, update, remove, getLedger } from '../controllers/customers.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('customers:view'), getAll);
router.get('/:id/ledger', authenticateToken, getLedger);
router.get('/:id', authenticateToken, requirePermission('customers:view'), getById);
router.post('/', authenticateToken, requirePermission('customers:create'), create);
router.put('/:id', authenticateToken, requirePermission('customers:update'), update);
router.delete('/:id', authenticateToken, requirePermission('customers:delete'), remove);

export default router;
