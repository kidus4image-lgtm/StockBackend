import { Router } from 'express';
import { getSettings, updateSettings, getPOSConnections, updatePOSConnections, deletePOSConnection } from '../controllers/settings.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('settings:view'), getSettings);
router.put('/', authenticateToken, requirePermission('settings:update'), updateSettings);
router.get('/pos-connections', authenticateToken, requirePermission('settings:view'), getPOSConnections);
router.post('/pos-connections', authenticateToken, requirePermission('settings:update'), updatePOSConnections);
router.delete('/pos-connections/:id', authenticateToken, requirePermission('settings:update'), deletePOSConnection);

export default router;
