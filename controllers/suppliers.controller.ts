import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getSuppliers(req: AuthenticatedRequest, res: Response) {
  try {
    const includeAll = req.query.all === 'true';
    const suppliers = await prisma.supplier.findMany({
      where: includeAll ? undefined : { isActive: true },
      orderBy: { name: 'asc' }
    });
    res.json(suppliers);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch suppliers' });
  }
}

export async function getSupplierById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const supplier = await prisma.supplier.findUnique({
      where: { id },
      include: {
        purchaseOrders: {
          orderBy: { createdAt: 'desc' },
          take: 10
        },
        purchaseReceipts: {
          orderBy: { createdAt: 'desc' },
          take: 10
        }
      }
    });
    if (!supplier) return res.status(404).json({ error: 'Supplier not found' });
    res.json(supplier);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch supplier' });
  }
}

export async function createSupplier(req: AuthenticatedRequest, res: Response) {
  try {
    const { name, contactPerson, phone, email, address, tinNumber } = req.body;
    const supplier = await prisma.supplier.create({
      data: { name, contactPerson, phone, email, address, tinNumber }
    });
    res.status(201).json(supplier);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Supplier name or TIN already exists' });
    }
    res.status(500).json({ error: 'Failed to create supplier' });
  }
}

export async function updateSupplier(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { name, contactPerson, phone, email, address, tinNumber, isActive } = req.body;
    const supplier = await prisma.supplier.update({
      where: { id },
      data: { name, contactPerson, phone, email, address, tinNumber, isActive }
    });
    res.json(supplier);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'Supplier name or TIN already exists' });
    }
    res.status(500).json({ error: 'Failed to update supplier' });
  }
}

export async function deleteSupplier(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    await prisma.supplier.update({
      where: { id },
      data: { isActive: false }
    });
    res.json({ message: 'Supplier deactivated' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to deactivate supplier' });
  }
}

export async function reactivateSupplier(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const supplier = await prisma.supplier.update({
      where: { id },
      data: { isActive: true }
    });
    res.json(supplier);
  } catch (err) {
    res.status(500).json({ error: 'Failed to reactivate supplier' });
  }
}