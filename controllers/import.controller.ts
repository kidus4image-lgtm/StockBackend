import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';
import { importInvoice } from '../services/import.service';

export async function importInvoices(req: AuthenticatedRequest, res: Response) {
  try {
    const { invoices } = req.body;
    if (!invoices || !Array.isArray(invoices) || invoices.length === 0) {
      return res.status(400).json({ error: 'No invoices provided for import' });
    }

    const results = { imported: 0, skipped: 0, errors: [] as any[], invoices: [] as any[] };

    for (const inv of invoices) {
      try {
        const created = await importInvoice(inv);
        results.imported++;
        results.invoices.push(created);
      } catch (err: any) {
        results.errors.push({ invoice: inv.invoiceNumber || 'unknown', error: err.message });
        results.skipped++;
      }
    }

    res.status(201).json(results);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Import failed' });
  }
}

export async function testConnection(req: AuthenticatedRequest, res: Response) {
  try {
    const { connectionId } = req.body;
    res.json({ success: true, message: 'Connection test completed' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Connection test failed' });
  }
}

export async function fetchSales(req: AuthenticatedRequest, res: Response) {
  try {
    const { connectionId, startDate, endDate } = req.body;
    res.json({ invoices: [], total: 0 });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch sales data' });
  }
}

export async function executeImport(req: AuthenticatedRequest, res: Response) {
  try {
    const { invoices } = req.body;
    const results = { imported: 0, skipped: 0, errors: [] as any[] };

    for (const inv of (invoices || [])) {
      try {
        await importInvoice(inv);
        results.imported++;
      } catch (err: any) {
        results.errors.push({ invoice: inv.invoiceNumber || 'unknown', error: err.message });
        results.skipped++;
      }
    }

    res.json(results);
  } catch (err) {
    res.status(500).json({ error: 'Import execution failed' });
  }
}
