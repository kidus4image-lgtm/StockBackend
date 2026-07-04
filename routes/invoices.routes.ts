import { Router } from 'express';
import { getAll, getById, create, update, remove, voidCtrl, getFiltered, getDashboardStats } from '../controllers/invoices.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/dashboard-stats', authenticateToken, requirePermission('invoices:view'), getDashboardStats);
router.get('/', authenticateToken, requirePermission('invoices:view'), getAll);
router.get('/filter', authenticateToken, requirePermission('invoices:view'), getFiltered);
router.get('/:id', authenticateToken, requirePermission('invoices:view'), getById);
router.post('/', authenticateToken, requirePermission('invoices:create'), create);
router.put('/:id', authenticateToken, requirePermission('invoices:update'), update);
router.delete('/:id', authenticateToken, requirePermission('invoices:delete'), remove);
router.put('/:id/void', authenticateToken, requirePermission('invoices:void'), voidCtrl);

export default router;
