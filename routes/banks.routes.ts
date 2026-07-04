import { Router } from 'express';
import { getAll, getById, create, getDashboardStats, getBankLedger } from '../controllers/banks.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/dashboard-stats', authenticateToken, requirePermission('banks:view'), getDashboardStats);
router.get('/', authenticateToken, requirePermission('banks:view'), getAll);
router.get('/:id/ledger', authenticateToken, requirePermission('banks:view'), getBankLedger);
router.get('/:id', authenticateToken, requirePermission('banks:view'), getById);
router.post('/', authenticateToken, requirePermission('banks:manage'), create);

export default router;
