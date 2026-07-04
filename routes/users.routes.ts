import { Router } from 'express';
import { getAll, getById, create, update, remove } from '../controllers/users.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('users:view'), getAll);
router.get('/:id', authenticateToken, requirePermission('users:view'), getById);
router.post('/', authenticateToken, requirePermission('users:create'), create);
router.put('/:id', authenticateToken, requirePermission('users:update'), update);
router.delete('/:id', authenticateToken, requirePermission('users:delete'), remove);

export default router;
