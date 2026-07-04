import { Router } from 'express';
import { chat } from '../controllers/chat.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.post('/', authenticateToken, requirePermission('chat:use'), chat);

export default router;
