import { Router } from 'express';
import { getCashierDashboard } from '../controllers/cashier-dashboard.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('dashboard:view'), getCashierDashboard);

export default router;
