import { Router } from 'express';
import { getAll, create, resolve, remove } from '../controllers/reminders.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('reminders:view'), getAll);
router.post('/', authenticateToken, requirePermission('reminders:create'), create);
router.put('/:id/resolve', authenticateToken, requirePermission('reminders:create'), resolve);
router.delete('/:id', authenticateToken, requirePermission('reminders:delete'), remove);

export default router;
