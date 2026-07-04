/**
 * INTEGRATION TESTS — createAdjustment (inventory.controller.ts)
 * Type: Integration (mocked Prisma)
 * Covers: addition, reduction, reduction-below-zero guard, reduction-below-reserved guard, audit record creation
 */

import { mockDeep, DeepMockProxy } from 'jest-mock-extended';
import { PrismaClient } from '@prisma/client';

// Mock the prisma singleton before importing the controller
jest.mock('../config/database', () => ({
  __esModule: true,
  default: mockDeep<PrismaClient>(),
}));

import prisma from '../config/database';
import { createAdjustment } from '../controllers/inventory.controller';

const prismaMock = prisma as unknown as DeepMockProxy<PrismaClient>;

// Helper: build a mock express req/res pair
function makeReqRes(body: object, user = { username: 'test-user' }) {
  const req: any = { body, user };
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const res: any = { json, status };
  return { req, res, json, status };
}

// Silence the notifyLowStock side-effect
jest.mock('../services/notification.service', () => ({
  notifyLowStock: jest.fn().mockResolvedValue(undefined),
}));

beforeEach(() => {
  jest.clearAllMocks();
});

// ─── Addition ─────────────────────────────────────────────────────────────────

describe('createAdjustment — Addition', () => {
  test('increases batch.quantity and creates adjustment record', async () => {
    const fakeBatch = { id: 1, quantity: 50, reservedQuantity: 10 };
    const fakeAdj   = { id: 99, adjustmentType: 'Addition', quantityChanged: 20 };

    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.batch.findUnique.mockResolvedValue(fakeBatch as any);
    prismaMock.batch.update.mockResolvedValue({ ...fakeBatch, quantity: 70 } as any);
    prismaMock.inventoryAdjustment.create.mockResolvedValue(fakeAdj as any);

    const { req, res, json } = makeReqRes({
      productId: 1, batchId: 1, adjustmentType: 'Addition', quantityChanged: 20, reason: 'Received extra'
    });

    await createAdjustment(req, res);

    expect(prismaMock.batch.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { quantity: 70 },
    });
    expect(json).toHaveBeenCalledWith(fakeAdj);
  });
});

// ─── Reduction — valid ────────────────────────────────────────────────────────

describe('createAdjustment — Reduction', () => {
  test('decreases batch.quantity when reduction leaves room above reserved', async () => {
    // qty=50, reserved=10, reduce 30 → newQty=20 ≥ 10 → allowed
    const fakeBatch = { id: 1, quantity: 50, reservedQuantity: 10 };
    const fakeAdj   = { id: 100, adjustmentType: 'Reduction', quantityChanged: 30 };

    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.batch.findUnique.mockResolvedValue(fakeBatch as any);
    prismaMock.batch.update.mockResolvedValue({ ...fakeBatch, quantity: 20 } as any);
    prismaMock.inventoryAdjustment.create.mockResolvedValue(fakeAdj as any);

    const { req, res, json } = makeReqRes({
      productId: 1, batchId: 1, adjustmentType: 'Reduction', quantityChanged: 30, reason: 'Damaged'
    });

    await createAdjustment(req, res);

    expect(prismaMock.batch.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { quantity: 20 },
    });
    expect(json).toHaveBeenCalledWith(fakeAdj);
  });

  test('reduction to exactly reserved amount is allowed', async () => {
    // qty=50, reserved=30, reduce 20 → newQty=30 = reserved → allowed
    const fakeBatch = { id: 1, quantity: 50, reservedQuantity: 30 };
    const fakeAdj   = { id: 101, adjustmentType: 'Reduction', quantityChanged: 20 };

    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.batch.findUnique.mockResolvedValue(fakeBatch as any);
    prismaMock.batch.update.mockResolvedValue({ ...fakeBatch, quantity: 30 } as any);
    prismaMock.inventoryAdjustment.create.mockResolvedValue(fakeAdj as any);

    const { req, res, json } = makeReqRes({
      productId: 1, batchId: 1, adjustmentType: 'Reduction', quantityChanged: 20, reason: 'Write-off'
    });

    await createAdjustment(req, res);
    expect(json).toHaveBeenCalledWith(fakeAdj);
  });
});

// ─── Reduction — guard: below zero ───────────────────────────────────────────

describe('createAdjustment — Guard: below zero', () => {
  test('returns 400 when reduction exceeds total quantity', async () => {
    const fakeBatch = { id: 1, quantity: 10, reservedQuantity: 0 };

    prismaMock.$transaction.mockImplementation(async (fn: any) => {
      // The controller throws inside the transaction; mock needs to propagate it
      return fn(prismaMock);
    });
    prismaMock.batch.findUnique.mockResolvedValue(fakeBatch as any);

    const { req, res, status, json } = makeReqRes({
      productId: 1, batchId: 1, adjustmentType: 'Reduction', quantityChanged: 15, reason: 'Error'
    });

    await createAdjustment(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('only 10 in stock') })
    );
  });
});

// ─── Reduction — guard: below reserved ───────────────────────────────────────

describe('createAdjustment — Guard: below reserved', () => {
  test('returns 400 when reduction would leave quantity below reserved', async () => {
    // qty=50, reserved=40, reduce 15 → newQty=35 < 40 reserved → BLOCKED
    const fakeBatch = { id: 1, quantity: 50, reservedQuantity: 40 };

    prismaMock.$transaction.mockImplementation(async (fn: any) => fn(prismaMock));
    prismaMock.batch.findUnique.mockResolvedValue(fakeBatch as any);

    const { req, res, status, json } = makeReqRes({
      productId: 1, batchId: 1, adjustmentType: 'Reduction', quantityChanged: 15, reason: 'Error'
    });

    await createAdjustment(req, res);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining('Cannot reduce quantity below reserved') })
    );
  });
});
