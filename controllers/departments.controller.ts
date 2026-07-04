import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const departments = await prisma.department.findMany({
      orderBy: { departmentName: 'asc' }
    });
    res.json(departments);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch departments' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { departmentName } = req.body;
    const department = await prisma.department.create({ data: { departmentName } });
    res.status(201).json(department);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create department' });
  }
}
