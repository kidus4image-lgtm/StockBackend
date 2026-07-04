import express from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config/env';
import { hasPermission, Permission } from '../permissions';
import { AuthenticatedRequest } from './request';

export const authenticateToken = (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err: any, decoded: any) => {
    if (err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
    req.user = decoded;
    next();
  });
};

export const requirePermission = (...permissions: Permission[]) => {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const userRole = req.user.role.toLowerCase();
    const isAdmin = userRole === 'admin' || userRole === 'administrator';

    if (isAdmin) {
      return next();
    }

    const hasAccess = permissions.some(p => hasPermission(userRole, p));
    if (!hasAccess) {
      return res.status(403).json({
        error: `Forbidden: Your role (${userRole}) does not have the required permissions.`
      });
    }
    next();
  };
};

export const requireRole = (...allowed: string[]) => {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    const userRole = req.user.role.toLowerCase();
    const isAdmin = userRole === 'admin' || userRole === 'administrator';
    if (isAdmin) return next();
    if (allowed.map(r => r.toLowerCase()).includes(userRole)) return next();
    return res.status(403).json({
      error: `Forbidden: This action requires one of the following roles: ${allowed.join(', ')}.`
    });
  };
};
