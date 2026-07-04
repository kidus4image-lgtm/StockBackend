import { Router } from 'express';
import { getInvoiceReport, getPaymentReport, getCustomerReport, getEmployeeReport, getDashboardReport, getOrderReport, getProcurementReport } from '../controllers/reports.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('reports:view'), getDashboardReport);
router.get('/invoices', authenticateToken, requirePermission('reports:view'), getInvoiceReport);
router.get('/payments', authenticateToken, requirePermission('reports:view'), getPaymentReport);
router.get('/customers', authenticateToken, requirePermission('reports:view'), getCustomerReport);
router.get('/employees', authenticateToken, requirePermission('reports:view'), getEmployeeReport);
router.get('/orders', authenticateToken, requirePermission('reports:view'), getOrderReport);
router.get('/procurement', authenticateToken, requirePermission('reports:view'), getProcurementReport);

export default router;
