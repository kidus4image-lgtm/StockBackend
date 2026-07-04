import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getSettings(req: AuthenticatedRequest, res: Response) {
  try {
    let settings = await prisma.systemSettings.findFirst();
    if (!settings) {
      settings = await prisma.systemSettings.create({
        data: { id: 1, withholdPercent: 2.0, creditGraceDays: 30, cashGraceDays: 3, expiryNotificationDays: 60, blockDirectInvoice: false }
      });
    }
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch settings' });
  }
}

export async function updateSettings(req: AuthenticatedRequest, res: Response) {
  try {
    const { withholdPercent, creditGraceDays, cashGraceDays, expiryNotificationDays, expiryDisplayType, blockDirectInvoice, companyName, companyLogo, companyAddress, companyPhone, registrationNumber, reportAccentColor } = req.body;
    const data: any = {};
    if (withholdPercent !== undefined) data.withholdPercent = parseFloat(withholdPercent);
    if (creditGraceDays !== undefined) data.creditGraceDays = parseInt(creditGraceDays);
    if (cashGraceDays !== undefined) data.cashGraceDays = parseInt(cashGraceDays);
    if (expiryNotificationDays !== undefined) data.expiryNotificationDays = parseInt(expiryNotificationDays);
    if (expiryDisplayType !== undefined) data.expiryDisplayType = expiryDisplayType;
    if (blockDirectInvoice !== undefined) data.blockDirectInvoice = Boolean(blockDirectInvoice);
    if (companyName !== undefined) data.companyName = companyName;
    if (companyLogo !== undefined) data.companyLogo = companyLogo;
    if (companyAddress !== undefined) data.companyAddress = companyAddress;
    if (companyPhone !== undefined) data.companyPhone = companyPhone;
    if (registrationNumber !== undefined) data.registrationNumber = registrationNumber;
    if (reportAccentColor !== undefined) data.reportAccentColor = reportAccentColor;

    const existing = await prisma.systemSettings.findFirst();
    if (!existing) {
      data.id = 1;
      const created = await prisma.systemSettings.create({ data });
      return res.json(created);
    }
    const updated = await prisma.systemSettings.update({ where: { id: existing.id }, data });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update settings' });
  }
}

export async function getPOSConnections(req: AuthenticatedRequest, res: Response) {
  try {
    const settings = await prisma.systemSettings.findFirst();
    const connections = settings?.posConnections ? JSON.parse(settings.posConnections) : [];
    res.json(connections);
  } catch (err) {
    res.json([]);
  }
}

export async function updatePOSConnections(req: AuthenticatedRequest, res: Response) {
  try {
    const payload = req.body;
    const existing = await prisma.systemSettings.findFirst();
    let connections: any[] = existing?.posConnections ? JSON.parse(existing.posConnections) : [];

    if (payload.id) {
      // Update existing connection
      const idx = connections.findIndex((c: any) => c.id === payload.id);
      if (idx >= 0) connections[idx] = payload;
      else connections.push(payload);
    } else {
      // Add new connection with generated id
      payload.id = Date.now().toString();
      connections.push(payload);
    }

    if (existing) {
      await prisma.systemSettings.update({
        where: { id: existing.id },
        data: { posConnections: JSON.stringify(connections) }
      });
    } else {
      await prisma.systemSettings.create({
        data: { id: 1, posConnections: JSON.stringify(connections) }
      });
    }
    res.json(connections);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update POS connections' });
  }
}

export async function deletePOSConnection(req: AuthenticatedRequest, res: Response) {
  try {
    const id = req.params.id as string;
    const existing = await prisma.systemSettings.findFirst();
    if (!existing) return res.status(404).json({ error: 'Settings not found' });
    const connections: any[] = (existing as any).posConnections ? JSON.parse((existing as any).posConnections) : [];
    const filtered = connections.filter((c: any) => c.id !== id);
    await prisma.systemSettings.update({
      where: { id: existing.id },
      data: { posConnections: JSON.stringify(filtered) } as any
    });
    res.json({ message: 'Connection deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete POS connection' });
  }
}
