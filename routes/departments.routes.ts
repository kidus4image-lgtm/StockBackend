import { Router } from 'express';
import { getAll, create } from '../controllers/departments.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('employees:view'), getAll);
router.post('/', authenticateToken, requirePermission('employees:create'), create);

export default router;
