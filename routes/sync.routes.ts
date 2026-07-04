import { Router } from 'express';
import { syncItems, syncPurchases, syncPurchaseData, syncCustomers } from '../controllers/sync.controller';

const router = Router();

router.post('/items', syncItems);
router.post('/purchases', syncPurchases);
router.post('/purchase', syncPurchaseData);
router.post('/customers', syncCustomers);

export default router;
