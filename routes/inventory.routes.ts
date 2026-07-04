import { Router } from 'express';
import { getProducts, getProductById, createProduct, updateProduct, deleteProduct, getBatches, createBatch, getAdjustments, createAdjustment, getReservedReport, updateProductPrice, getProductPriceHistory } from '../controllers/inventory.controller';
import { authenticateToken, requirePermission } from '../middleware/auth';

const router = Router();

router.get('/products', authenticateToken, requirePermission('inventory:view'), getProducts);
router.get('/products/:id', authenticateToken, requirePermission('inventory:view'), getProductById);
router.get('/products/:id/price-history', authenticateToken, requirePermission('inventory:view'), getProductPriceHistory);
router.post('/products', authenticateToken, requirePermission('inventory:manage'), createProduct);
router.put('/products/:id/price', authenticateToken, requirePermission('inventory:price'), updateProductPrice);
router.put('/products/:id', authenticateToken, requirePermission('inventory:manage'), updateProduct);
router.delete('/products/:id', authenticateToken, requirePermission('inventory:manage'), deleteProduct);

router.get('/batches', authenticateToken, requirePermission('inventory:view'), getBatches);
router.post('/batches', authenticateToken, requirePermission('stock:receive'), createBatch);

router.get('/adjustments', authenticateToken, requirePermission('inventory:view'), getAdjustments);
router.post('/adjustments', authenticateToken, requirePermission('inventory:adjust'), createAdjustment);

router.get('/reserved-report', authenticateToken, requirePermission('inventory:view'), getReservedReport);

export default router;
