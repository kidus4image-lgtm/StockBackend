import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    const notifications = await prisma.notification.findMany({
      where: {
        OR: [
          { userId: null },
          { userId }
        ]
      },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    res.json(notifications);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
}

export async function markRead(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id);
    const notification = await prisma.notification.findUnique({ where: { id } });
    if (!notification) return res.status(404).json({ error: 'Notification not found' });
    await prisma.notification.update({ where: { id }, data: { isRead: true } });
    res.json({ message: 'Marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
}

export async function markAllRead(req: AuthenticatedRequest, res: Response) {
  try {
    const userId = req.user?.userId;
    await prisma.notification.updateMany({
      where: {
        OR: [
          { userId: null },
          { userId }
        ],
        isRead: false
      },
      data: { isRead: true }
    });
    res.json({ message: 'All marked as read' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to mark all as read' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id);
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Notification not found' });
    await prisma.notification.delete({ where: { id } });
    res.json({ message: 'Notification deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete notification' });
  }
}
