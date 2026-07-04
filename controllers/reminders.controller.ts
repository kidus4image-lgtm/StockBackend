import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const reminders = await prisma.reminder.findMany({
      include: { customer: true },
      orderBy: { id: 'desc' }
    });
    res.json(reminders);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch reminders' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { customerId, message } = req.body;
    if (!customerId) return res.status(400).json({ error: 'Customer ID is required' });
    if (!message) return res.status(400).json({ error: 'Message is required' });

    const reminder = await prisma.reminder.create({
      data: { customerId: parseInt(customerId as string), message }
    });
    res.status(201).json(reminder);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create reminder' });
  }
}

export async function resolve(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.reminder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Reminder not found' });
    if (existing.isResolved) return res.status(400).json({ error: 'Reminder is already resolved' });

    const updated = await prisma.reminder.update({
      where: { id },
      data: { isResolved: true, resolvedAt: new Date(), resolvedBy: req.user?.userId }
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to resolve reminder' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.reminder.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Reminder not found' });
    await prisma.reminder.delete({ where: { id } });
    res.json({ message: 'Reminder deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete reminder' });
  }
}
