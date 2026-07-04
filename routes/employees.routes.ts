import { Router } from 'express';
import { getAll, getById, getStats, create, update, remove } from '../controllers/employees.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('employees:view'), getAll);
router.get('/stats', authenticateToken, requirePermission('employees:view'), getStats);
router.get('/:id', authenticateToken, requirePermission('employees:view'), getById);
router.post('/', authenticateToken, requirePermission('employees:create'), create);
router.put('/:id', authenticateToken, requirePermission('employees:update'), update);
router.delete('/:id', authenticateToken, requirePermission('employees:delete'), remove);

export default router;
