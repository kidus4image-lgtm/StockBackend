import { Router } from 'express';
import { subscribe, unsubscribe } from '../controllers/push.controller';
import { authenticateToken } from '../middleware/auth';

const router = Router();

router.post('/subscribe', authenticateToken, subscribe);
router.delete('/unsubscribe', authenticateToken, unsubscribe);

export default router;
