import { Prisma } from '@prisma/client';

type AdjustmentType = 'Addition' | 'Reduction';

export async function logInventoryAdjustment(
  tx: Prisma.TransactionClient,
  params: {
    productId: number;
    batchId?: number | null;
    quantityChanged: number;
    reason: string;
    adjustedBy: string;
    adjustmentType?: AdjustmentType;
  },
) {
  return tx.inventoryAdjustment.create({
    data: {
      productId: params.productId,
      batchId: params.batchId ?? null,
      adjustmentType: params.adjustmentType || 'Addition',
      quantityChanged: params.quantityChanged,
      reason: params.reason,
      adjustedBy: params.adjustedBy,
    },
  });
}
