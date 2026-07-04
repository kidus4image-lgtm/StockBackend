import { Response } from 'express';
import bcrypt from 'bcrypt';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        username: true,
        role: true,
        employeeId: true,
        customerId: true,
        createdAt: true,
        updatedAt: true,
        employee: { select: { id: true, firstName: true, middleName: true, lastName: true } }
      }
    });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch users' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const user = await prisma.user.findUnique({
      where: { id },
      select: { id: true, username: true, role: true, employeeId: true, customerId: true, createdAt: true, updatedAt: true }
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { username, password, role, employeeId } = req.body;
    if (!username) return res.status(400).json({ error: 'Username is required' });
    if (!password) return res.status(400).json({ error: 'Password is required' });
    if (!role) return res.status(400).json({ error: 'Role is required' });

    const existing = await prisma.user.findFirst({ where: { username } });
    if (existing) return res.status(400).json({ error: 'Username already exists' });

    const validRoles = ['admin', 'manager', 'finance', 'cashier', 'store_user', 'sales_user'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ error: `Invalid role. Must be one of: ${validRoles.join(', ')}` });
    }

    if (employeeId) {
      const employee = await prisma.employee.findUnique({ where: { id: parseInt(employeeId) } });
      if (!employee) return res.status(400).json({ error: 'Employee not found' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await prisma.user.create({
      data: { username, passwordHash: hashedPassword, role, employeeId: employeeId ? parseInt(employeeId) : null },
      select: { id: true, username: true, role: true, employeeId: true, customerId: true, createdAt: true, updatedAt: true }
    });
    res.status(201).json(newUser);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create user' });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'User not found' });

    const { username, password, role, employeeId } = req.body;
    const data: any = {};
    if (username !== undefined) data.username = username;
    if (password !== undefined) data.passwordHash = await bcrypt.hash(password, 10);
    if (role !== undefined) {
      const validRoles = ['admin', 'manager', 'finance', 'cashier', 'store_user', 'sales_user'];
      if (!validRoles.includes(role)) {
        return res.status(400).json({ error: `Invalid role. Must be one of: ${validRoles.join(', ')}` });
      }
      data.role = role;
    }
    if (employeeId !== undefined) data.employeeId = employeeId ? parseInt(employeeId) : null;

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: { id: true, username: true, role: true, employeeId: true, customerId: true, createdAt: true, updatedAt: true }
    });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update user' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'User not found' });
    if (existing.role === 'admin') return res.status(400).json({ error: 'Cannot delete an admin user' });
    await prisma.user.delete({ where: { id } });
    res.json({ message: 'User deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete user' });
  }
}
