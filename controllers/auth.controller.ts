import { Response } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import prisma from '../config/database';
import { JWT_SECRET } from '../config/env';
import { AuthenticatedRequest } from '../middleware/request';

export async function login(req: AuthenticatedRequest, res: Response) {
  try {
    const { username, password } = req.body;
    if (!username) return res.status(400).json({ error: 'Username is required' });
    if (!password) return res.status(400).json({ error: 'Password is required' });

    const user = await prisma.user.findFirst({ where: { username } });
    if (!user) return res.status(404).json({ error: 'User not found' });

    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) return res.status(401).json({ error: 'Incorrect password' });

    const tokenData: any = { userId: user.id, username: user.username, role: user.role, employeeId: user.employeeId, customerId: user.customerId };
    const token = jwt.sign(tokenData, JWT_SECRET, { expiresIn: '8h' });

    const userInfo = { ...tokenData, id: user.id };
    res.json({ token, user: userInfo });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
}

export async function verifyToken(req: AuthenticatedRequest, res: Response) {
  if (req.user) {
    res.json({ valid: true, user: req.user });
  } else {
    res.status(401).json({ valid: false });
  }
}
