import { Router } from 'express';
import { getAll, markRead, markAllRead, remove } from '../controllers/notifications.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('notifications:view'), getAll);
router.patch('/:id/read', authenticateToken, requirePermission('notifications:view'), markRead);
router.patch('/read-all', authenticateToken, requirePermission('notifications:view'), markAllRead);
router.delete('/:id', authenticateToken, requirePermission('notifications:delete'), remove);

export default router;
