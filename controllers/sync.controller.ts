import { Request, Response } from "express";
import prisma from "../config/database";
import { logInventoryAdjustment } from "../services/inventory-adjustment.service";
import { parseFlexiblePosDate } from "../utils/pos-date";

// Logging helper function
function log(message: string, data?: any) {
  console.log(`[${new Date().toISOString()}] [SYNC] ${message}`);
  if (data) {
    console.log(JSON.stringify(data, null, 2));
  }
}

function logError(message: string, error?: any) {
  console.error(`[${new Date().toISOString()}] [SYNC ERROR] ${message}`);
  if (error) {
    console.error("Error details:", error);
    if (error.stack) {
      console.error(error.stack);
    }
  }
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function buildPurchaseReceiptFailurePayload(rc: any, error: string, item?: any) {
  return {
    receiptNumber: rc?.receiptNumber ?? null,
    referenceNumber: rc?.referenceNumber ?? null,
    vendorName: rc?.vendorName ?? null,
    memo: rc?.memo ?? null,
    receivedDate: rc?.TransactionDate ?? rc?.receiptDate ?? null,
    rowType: item ? 'receipt-item' : 'receipt',
    error,
    item: item
      ? {
          itemCode: item?.itemCode ?? null,
          itemName: item?.itemName ?? null,
          batchNumber: item?.batchNumber ?? null,
          quantity: item?.quantity ?? null,
          unitAmount: item?.unitAmount ?? null,
          expiryDate: item?.expiryDate ?? null,
        }
      : undefined,
    source: {
      ...rc,
      items: Array.isArray(rc?.items)
        ? rc.items.map((receiptItem: any) => ({
            itemCode: receiptItem?.itemCode ?? null,
            itemName: receiptItem?.itemName ?? null,
            batchNumber: receiptItem?.batchNumber ?? null,
            quantity: receiptItem?.quantity ?? null,
            unitAmount: receiptItem?.unitAmount ?? null,
            expiryDate: receiptItem?.expiryDate ?? null,
          }))
        : [],
    },
  };
}

export async function syncItems(req: Request, res: Response) {
  log("syncItems called");
  try {
    const { items } = req.body;
    if (!items?.length) {
      log("No items provided");
      return res.status(400).json({ error: "No items provided" });
    }

    log(`Processing ${items.length} items`);
    const result = { created: 0, updated: 0, skipped: 0, failed: [] as any[] };

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      try {
        log(
          `Processing item ${i + 1}/${items.length}: ${item.sku || item.name}`,
        );
        const existing = await prisma.product.findFirst({
          where: {
            OR: [{ sku: item.sku }, { name: item.name }],
          },
        });

        const productData = {
          name: item.name.toUpperCase(),
          sku: item.sku.toUpperCase(),
          price: item.price || 0,
          minStock: 10,
          purchaseUnit: item.purchaseUnit.toUpperCase() || "Unit",
          sellingUnit: item.sellingUnit.toUpperCase() || "Unit",
          conversionFactor: item.conversionFactor || 1,
          description: item.description.toUpperCase() || null,
        };

        if (existing) {
          // await prisma.product.update({
          //   where: { id: existing.id },
          //   data: productData,
          // });
          result.skipped++;
          log(`Skipped existing item: ${item.sku || item.name}`);
        } else {
          await prisma.product.create({ data: productData });
          result.created++;
          log(`Created new item: ${item.sku || item.name}`);
        }
      } catch (err: any) {
        logError(`Failed to process item ${item.sku || item.name}`, err);
        result.failed.push({
          sku: item.sku,
          name: item.name,
          error: err.message,
        });
      }
    }

    log("syncItems completed", result);
    res.json({ success: true, result });
  } catch (err: any) {
    logError("syncItems failed", err);
    res.status(500).json({ error: err.message || "Sync failed" });
  }
}

export async function syncPurchaseData(req: Request, res: Response) {
  try {
    const { suppliers, products, purchaseOrders, purchaseReceipts } = req.body;
    const result = {
      suppliers: { created: 0, updated: 0, failed: [] as any[] },
      products: { created: 0, updated: 0, failed: [] as any[] },
      purchaseOrders: { created: 0, failed: [] as any[] },
      purchaseReceipts: { created: 0, skipped: 0, failed: [] as any[] },
    };

    if (suppliers?.length) {
      for (const s of suppliers) {
        try {
          const existing = await prisma.supplier.findFirst({
            where: {
              OR: [
                { name: s.name },
                ...(s.tinNumber ? [{ tinNumber: s.tinNumber }] : []),
              ],
            },
          });
          if (existing) {
            await prisma.supplier.update({
              where: { id: existing.id },
              data: s,
            });
            result.suppliers.updated++;
          } else {
            const tin =
              s.tinNumber ||
              `SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            await prisma.supplier.create({ data: { ...s, tinNumber: tin } });
            result.suppliers.created++;
          }
        } catch (err: any) {
          result.suppliers.failed.push({ name: s.name, error: err.message });
        }
      }
    }

    if (products?.length) {
      for (const p of products) {
        try {
          const existing = await prisma.product.findFirst({
            where: { OR: [{ sku: p.sku }, { name: p.name }] },
          });
          if (existing) {
            await prisma.product.update({
              where: { id: existing.id },
              data: p,
            });
            result.products.updated++;
          } else {
            await prisma.product.create({ data: p });
            result.products.created++;
          }
        } catch (err: any) {
          result.products.failed.push({
            name: p.name,
            sku: p.sku,
            error: err.message,
          });
        }
      }
    }

    if (purchaseOrders?.length) {
      for (const po of purchaseOrders) {
        try {
          const supplier = await prisma.supplier.findFirst({
            where: { name: po.supplierName },
          });
          if (!supplier) {
            result.purchaseOrders.failed.push({
              poNumber: po.poNumber,
              error: `Supplier '${po.supplierName}' not found`,
            });
            continue;
          }
          const existing = await prisma.purchaseOrder.findUnique({
            where: { poNumber: po.poNumber },
          });
          if (existing) {
            result.purchaseOrders.failed.push({
              poNumber: po.poNumber,
              error: "Already exists",
            });
            continue;
          }
          const totalAmount = po.items.reduce(
            (sum: number, i: any) => sum + i.quantity * i.purchasePrice,
            0,
          );
          await prisma.purchaseOrder.create({
            data: {
              poNumber: po.poNumber,
              supplierId: supplier.id,
              status: po.status || "Sent",
              orderDate: new Date(po.orderDate),
              expectedDate: po.expectedDate ? new Date(po.expectedDate) : null,
              totalAmount,
              notes: po.notes,
              createdBy: "SYNC",
              items: {
                create: po.items.map((i: any) => ({
                  productId: i.productId,
                  quantity: i.quantity,
                  purchasePrice: i.purchasePrice,
                })),
              },
            },
          });
          result.purchaseOrders.created++;
        } catch (err: any) {
          result.purchaseOrders.failed.push({
            poNumber: po.poNumber,
            error: err.message,
          });
        }
      }
    }

    if (purchaseReceipts?.length) {
      for (const rc of purchaseReceipts) {
        try {
          const po = await prisma.purchaseOrder.findUnique({
            where: { poNumber: rc.poNumber },
          });
          if (!po) {
            result.purchaseReceipts.failed.push({
              receiptNumber: rc.receiptNumber,
              error: `PO '${rc.poNumber}' not found`,
            });
            continue;
          }
          const supplier = await prisma.supplier.findFirst({
            where: { name: rc.supplierName },
          });
          if (!supplier) {
            result.purchaseReceipts.failed.push({
              receiptNumber: rc.receiptNumber,
              error: `Supplier '${rc.supplierName}' not found`,
            });
            continue;
          }
          const receiptNumber =
            rc.receiptNumber ||
            `GRN-SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          await prisma.$transaction(async (tx) => {
            const receipt = await tx.purchaseReceipt.create({
              data: {
                receiptNumber,
                purchaseOrderId: po.id,
                supplierId: supplier.id,
                receivedDate: rc.receivedDate
                  ? new Date(rc.receivedDate)
                  : new Date(),
                receivedBy: "SYNC",
                notes: rc.notes,
              },
            });
            for (const item of rc.items) {
              const existingReceiptItem = await tx.purchaseReceiptItem.findFirst({
                where: {
                  purchaseReceiptId: receipt.id,
                  batchNumber: item.batchNumber,
                },
              });
              if (existingReceiptItem) {
                result.purchaseReceipts.skipped++;
                continue;
              }

              await tx.purchaseReceiptItem.create({
                data: {
                  purchaseReceiptId: receipt.id,
                  purchaseOrderItemId: item.purchaseOrderItemId,
                  productId: item.productId,
                  batchNumber: item.batchNumber,
                  quantity: item.quantity,
                  purchasePrice: item.purchasePrice,
                  expiryDate: parseFlexiblePosDate(item.expiryDate) || null,
                },
              });
              await tx.batch.create({
                data: {
                  productId: item.productId,
                  batchNumber: item.batchNumber,
                  quantity: item.quantity,
                  initialQuantity: item.quantity,
                  purchasePrice: item.purchasePrice,
                  expiryDate: parseFlexiblePosDate(item.expiryDate) || null,
                  receivedDate: rc.receivedDate
                    ? new Date(rc.receivedDate)
                    : new Date(),
                },
              });
              await tx.purchaseOrderItem.update({
                where: { id: item.purchaseOrderItemId },
                data: { receivedQuantity: { increment: item.quantity } },
              });
            }
            const poItems = await tx.purchaseOrderItem.findMany({
              where: { purchaseOrderId: po.id },
            });
            const allReceived = poItems.every(
              (i) => i.receivedQuantity >= i.quantity,
            );
            await tx.purchaseOrder.update({
              where: { id: po.id },
              data: { status: allReceived ? "Received" : "Partial_Received" },
            });
          });
          result.purchaseReceipts.created++;
        } catch (err: any) {
          result.purchaseReceipts.failed.push({
            receiptNumber: rc.receiptNumber,
            error: err.message,
          });
        }
      }
    }

    res.json({ success: true, result });
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Sync failed" });
  }
}

export async function syncPurchases(req: Request, res: Response) {
  log("syncPurchases called");
  try {
    const { receipts } = req.body;
    if (!receipts?.length) {
      log("No receipts provided");
      return res.status(400).json({ error: "No receipts provided" });
    }

    log(`Processing ${receipts.length} receipts`);
    const result = {
      receipts: { created: 0, skipped: 0, failed: [] as any[] },
      batches: { created: 0, skipped: 0, failed: [] as any[] },
    };

    for (let i = 0; i < receipts.length; i++) {
      const rc = receipts[i];
      try {
        log(
          `Processing receipt ${i + 1}/${receipts.length}: ${rc.receiptNumber}`,
        );
        if (!Array.isArray(rc.items) || rc.items.length === 0) {
          logError(`Receipt ${rc.receiptNumber} has no items`, rc);
          result.receipts.failed.push({
            receiptNumber: rc.receiptNumber,
            referenceNumber: rc.referenceNumber,
            vendorName: rc.vendorName,
            error: 'Receipt has no items',
            payload: buildPurchaseReceiptFailurePayload(rc, 'Receipt has no items'),
          });
          continue;
        }
        const receiptNumber =
          rc.receiptNumber ||
          `POS-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        const existingReceipt = await prisma.purchaseReceipt.findUnique({
          where: { receiptNumber: receiptNumber },
        });
        if (existingReceipt) {
          log(`Receipt ${receiptNumber} already exists, skipping`);
          result.receipts.skipped++;
          continue;
        }

        const totalAmount = rc.items.reduce((sum: number, i: any) => {
          const quantity = Number(i.quantity);
          const unitAmount = Number(i.unitAmount) || 0;
          if (!Number.isFinite(quantity) || quantity <= 0) {
            return sum;
          }
          return sum + quantity * unitAmount;
        }, 0);
        log(`Receipt total amount: ${totalAmount}`);

        const receiptOutcome = await prisma.$transaction(async (tx) => {
          let supplierId = 1;
          if (rc.vendorName) {
            let supplier = await tx.supplier.findFirst({
              where: { name: rc.vendorName },
            });
            if (!supplier) {
              log(`Creating new supplier: ${rc.vendorName}`);
              supplier = await tx.supplier.create({
                data: {
                  name: rc.vendorName,
                  tinNumber: `POS-SYNC-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                },
              });
            }
            supplierId = supplier.id;
          }

          const po = await tx.purchaseOrder.create({
            data: {
              poNumber: receiptNumber,
              supplierId,
              status: "Received",
              orderDate: rc.TransactionDate
                ? new Date(rc.TransactionDate)
                : new Date(),
              totalAmount,
              notes: `Synced from POS - Ref: ${rc.referenceNumber || receiptNumber}`,
              createdBy: "POS-SYNC",
            },
          });
          log(`Created purchase order: ${po.poNumber}`);

          const receipt = await tx.purchaseReceipt.create({
            data: {
              receiptNumber,
              purchaseOrderId: po.id,
              supplierId,
              receivedDate:
                parseFlexiblePosDate(rc.TransactionDate) ||
                parseFlexiblePosDate(rc.receiptDate) ||
                new Date(),
              receivedBy: "POS-SYNC",
              notes: rc.memo || null,
            },
          });
          log(`Created purchase receipt: ${receipt.receiptNumber}`);

          let createdBatches = 0;

          for (const item of rc.items) {
            const quantity = Number(item.quantity);
            const unitAmount = Number(item.unitAmount) || 0;
            const batchNumber =
              item.batchNumber ||
              `BATCH-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

            if (!isPositiveFiniteNumber(quantity) || (!item.itemCode && !item.itemName)) {
              log(`Skipping invalid receipt item for receipt ${receiptNumber}`);
              result.batches.skipped++;
              result.batches.failed.push({
                receiptNumber,
                referenceNumber: rc.referenceNumber,
                vendorName: rc.vendorName,
                batchNumber,
                itemCode: item.itemCode ?? null,
                itemName: item.itemName ?? null,
                quantity,
                unitAmount,
                expiryDate: item.expiryDate ?? null,
                error: 'Missing required field or invalid quantity',
                payload: buildPurchaseReceiptFailurePayload(
                  rc,
                  'Missing required field or invalid quantity',
                  item,
                ),
              });
              continue;
            }

            log(
              `Processing receipt item: ${item.itemName || item.itemCode}, qty: ${quantity}`,
            );
            let product = null;
            if (item.itemCode) {
              product = await tx.product.findFirst({
                where: { sku: item.itemCode },
              });
              if (!product) {
                log(`Creating new product: ${item.itemName || item.itemCode}`);
                product = await tx.product.create({
                  data: {
                    name: item.itemName || item.itemCode,
                    sku: item.itemCode,
                    price: 0,
                    purchaseUnit: "PCS",
                    sellingUnit: "PCS",
                    minStock: 0,
                  },
                });
              }
            }

            if (!product) {
              const msg = `No product found or created for item: ${item.itemName || item.itemCode || 'unknown'}`;
              log(msg);
              result.batches.failed.push({
                receiptNumber,
                referenceNumber: rc.referenceNumber,
                vendorName: rc.vendorName,
                batchNumber: item.batchNumber || null,
                itemCode: item.itemCode ?? null,
                itemName: item.itemName ?? null,
                quantity,
                unitAmount,
                expiryDate: item.expiryDate ?? null,
                error: msg,
                payload: buildPurchaseReceiptFailurePayload(rc, msg, item),
              });
              continue;
            }

            const existingReceiptItem = await tx.purchaseReceiptItem.findFirst({
              where: {
                purchaseReceiptId: receipt.id,
                batchNumber,
              },
            });
            if (existingReceiptItem) {
              log(`Skipping duplicate receipt item for batch ${batchNumber}`);
              result.batches.skipped++;
              continue;
            }

            const poItem = await tx.purchaseOrderItem.create({
              data: {
                purchaseOrderId: po.id,
                productId: product.id,
                quantity: quantity,
                purchasePrice: unitAmount,
                receivedQuantity: quantity,
              },
            });

            await tx.purchaseReceiptItem.create({
              data: {
                purchaseReceiptId: receipt.id,
                purchaseOrderItemId: poItem.id,
                productId: product.id,
                batchNumber,
                quantity: quantity,
                purchasePrice: unitAmount,
                expiryDate: parseFlexiblePosDate(item.expiryDate) || null,
              },
            });

            const existingBatch = await tx.batch.findFirst({
              where: {
                productId: product.id,
                batchNumber,
              },
            });

            let batchId: number;
            const incomingExpiry = item.expiryDate ? parseFlexiblePosDate(item.expiryDate) : null;
            if (existingBatch) {
              const updateData: any = {
                quantity: { increment: quantity },
                initialQuantity: { increment: quantity },
              };
              if (incomingExpiry) {
                updateData.expiryDate = incomingExpiry;
              }
              log(`Updating existing batch: ${batchNumber}`);
              const updatedBatch = await tx.batch.update({
                where: { id: existingBatch.id },
                data: updateData,
              });
              batchId = updatedBatch.id;
            } else {
              log(`Creating new batch: ${batchNumber}`);
              const createdBatch = await tx.batch.create({
                data: {
                  productId: product.id,
                  batchNumber,
                  quantity: quantity,
                  initialQuantity: quantity,
                  purchasePrice: unitAmount,
                  expiryDate: incomingExpiry,
                  receivedDate:
                    parseFlexiblePosDate(rc.TransactionDate) ||
                    parseFlexiblePosDate(rc.receiptDate) ||
                    new Date(),
                },
              });
              batchId = createdBatch.id;
            }

            await logInventoryAdjustment(tx, {
              productId: product.id,
              batchId,
              quantityChanged: quantity,
              reason: `POS sync receipt ${receiptNumber}${rc.referenceNumber ? ` (ref ${rc.referenceNumber})` : ""}: ${item.itemName || item.itemCode}`,
              adjustedBy: "POS-SYNC",
              adjustmentType: "Addition",
            });
            createdBatches++;
          }

          return { receiptId: receipt.id, createdBatches };
        });

        if (result.receipts.failed.length === 0) {
          result.receipts.created++;
          result.batches.created += receiptOutcome.createdBatches;
        }
        log(`Receipt ${receiptNumber} processed successfully`);
      } catch (err: any) {
        logError(`Failed to process receipt ${rc.receiptNumber}`, err);
        result.receipts.failed.push({
          receiptNumber: rc.receiptNumber,
          referenceNumber: rc.referenceNumber,
          vendorName: rc.vendorName,
          error: err.message,
          payload: buildPurchaseReceiptFailurePayload(rc, err.message),
        });
      }
    }

    log("syncPurchases completed", result);
    res.json({ success: true, result });
  } catch (err: any) {
    logError("syncPurchases failed", err);
    res.status(500).json({ error: err.message || "Purchase sync failed" });
  }
}

export async function syncCustomers(req: Request, res: Response) {
  log("syncCustomers called");
  try {
    const { customers } = req.body;
    if (!customers?.length) {
      log("No customers provided");
      return res.status(400).json({ error: "No customers provided" });
    }

    log(`Processing ${customers.length} customers`);
    const result = { created: 0, updated: 0, skipped: 0, failed: [] as any[] };

    for (let i = 0; i < customers.length; i++) {
      const c = customers[i];
      try {
        log(
          `Processing customer ${i + 1}/${customers.length}: ${c.customerName}`,
        );
        if (!c.customerName || !c.posConsumerId) {
          log(`Skipping customer (missing required fields): ${c.customerName}`);
          result.skipped++;
          continue;
        }

        const existing = await prisma.customer.findFirst({
          where: {
            posConsumerId: c.posConsumerId,
          },
        });

        const customerData = {
          customerName: c.customerName,
          tinNumber: c.tinNumber,
          posConsumerId: c.posConsumerId,
          address: c.address || null,
          phoneNumber: c.phoneNumber || null,
          emailAddress: c.emailAddress || null,
          contactPerson: c.contactPerson || null,
          balance: 0,
        };

        if (existing) {
          await prisma.customer.update({
            where: { id: existing.id },
            data: customerData,
          });
          result.updated++;
          log(`Updated existing customer: ${c.customerName}`);
        } else {
          await prisma.customer.create({ data: customerData });
          result.created++;
          log(`Created new customer: ${c.customerName}`);
        }
      } catch (err: any) {
        logError(`Failed to process customer ${c.customerName}`, err);
        result.failed.push({
          customerName: c.customerName,
          posConsumerId: c.posConsumerId,
          error: err.message,
        });
      }
    }

    log("syncCustomers completed", result);
    res.json({ success: true, result });
  } catch (err: any) {
    logError("syncCustomers failed", err);
    res.status(500).json({ error: err.message || "Customer sync failed" });
  }
}
