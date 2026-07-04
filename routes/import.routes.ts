import { Router } from 'express';
import { importInvoices, testConnection, fetchSales, executeImport } from '../controllers/import.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.post('/', authenticateToken, requirePermission('import:invoices'), importInvoices);
router.post('/test-connection', authenticateToken, requirePermission('import:execute'), testConnection);
router.post('/fetch-sales', authenticateToken, requirePermission('import:execute'), fetchSales);
router.post('/execute', authenticateToken, requirePermission('import:invoices'), executeImport);

export default router;
