import { Router } from 'express';
import { getSellerDashboard, getActivityFeed } from '../controllers/seller-dashboard.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('dashboard:view'), getSellerDashboard);
router.get('/activity', authenticateToken, requirePermission('dashboard:view'), getActivityFeed);

export default router;
