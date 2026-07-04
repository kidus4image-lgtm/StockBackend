import { Router } from 'express';
import { getSuppliers, getSupplierById, createSupplier, updateSupplier, deleteSupplier, reactivateSupplier } from '../controllers/suppliers.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/', authenticateToken, requirePermission('suppliers:view'), getSuppliers);
router.get('/:id', authenticateToken, requirePermission('suppliers:view'), getSupplierById);
router.post('/', authenticateToken, requirePermission('suppliers:manage'), createSupplier);
router.put('/:id', authenticateToken, requirePermission('suppliers:manage'), updateSupplier);
router.delete('/:id', authenticateToken, requirePermission('suppliers:manage'), deleteSupplier);
router.put('/:id/reactivate', authenticateToken, requirePermission('suppliers:manage'), reactivateSupplier);

export default router;