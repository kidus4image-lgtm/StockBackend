import { Router } from 'express';
import {
  getChequesDueToday,
  getOverdueForDeposit,
  getUpcomingMaturity,
  getPendingClearance,
  getBouncedCheques,
  getCollectedThisPeriod,
  getCashVsChequeSummary,
  getChequeAging,
  getDepositBankBreakdown,
  getBulkPaymentTracker,
  getOverdueCount
} from '../controllers/cheque-collection-reports.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/cheques-due-today', authenticateToken, requirePermission('reports:view'), getChequesDueToday);
router.get('/overdue-for-deposit', authenticateToken, requirePermission('reports:view'), getOverdueForDeposit);
router.get('/upcoming-maturity', authenticateToken, requirePermission('reports:view'), getUpcomingMaturity);
router.get('/pending-clearance', authenticateToken, requirePermission('reports:view'), getPendingClearance);
router.get('/bounced-cheques', authenticateToken, requirePermission('reports:view'), getBouncedCheques);
router.get('/collected-this-period', authenticateToken, requirePermission('reports:view'), getCollectedThisPeriod);
router.get('/cash-vs-cheque-summary', authenticateToken, requirePermission('reports:view'), getCashVsChequeSummary);
router.get('/cheque-aging', authenticateToken, requirePermission('reports:view'), getChequeAging);
router.get('/deposit-bank-breakdown', authenticateToken, requirePermission('reports:view'), getDepositBankBreakdown);
router.get('/bulk-payment-tracker', authenticateToken, requirePermission('reports:view'), getBulkPaymentTracker);
router.get('/overdue-count', authenticateToken, requirePermission('reports:view'), getOverdueCount);

export default router;
