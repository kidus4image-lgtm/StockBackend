import express from 'express';

export interface AuthenticatedRequest extends express.Request {
  user?: {
    userId: number;
    username: string;
    role: string;
    employeeId?: number | null;
    customerId?: number | null;
  };
}
