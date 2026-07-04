import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function search(req: AuthenticatedRequest, res: Response) {
  try {
    const q = req.query.q as string | undefined;
    if (!q) {
      return res.status(400).json({ error: 'Search query (q) is required' });
    }

    const customers = await prisma.customer.findMany({
      where: { customerName: { contains: q } },
      take: 10
    });

    const invoices = await prisma.invoice.findMany({
      where: { OR: [{ invoiceNumber: { contains: q } }, { customer: { customerName: { contains: q } } }] },
      include: { customer: true },
      take: 10
    });

    res.json({ customers, invoices });
  } catch (err) {
    res.status(500).json({ error: 'Search failed' });
  }
}
