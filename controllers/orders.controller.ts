import { Response } from "express";
import prisma from "../config/database";
import { AuthenticatedRequest } from "../middleware/request";
import {
  notifyOrderPending,
  notifyOrderManagerApproved,
  notifyOrderFinanceApproved,
  notifyOrderStoreConfirmed,
  notifyOrderCompleted,
  notifyOrderRejected,
} from "../services/notification.service";
import { createInvoice } from "../services/invoice.service";

async function getAvailableStock(productId: number): Promise<number> {
  const batches = await prisma.batch.findMany({
    where: { productId },
    select: { quantity: true, reservedQuantity: true },
  });
  return batches.reduce((sum, b) => sum + (b.quantity - b.reservedQuantity), 0);
}

async function getAvailableStockTx(tx: any, productId: number): Promise<number> {
  const batches = await tx.batch.findMany({
    where: { productId },
    select: { quantity: true, reservedQuantity: true },
  });
  return batches.reduce((sum: number, b: any) => sum + (b.quantity - b.reservedQuantity), 0);
}


export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const userRole = req.user?.role?.toLowerCase();
    let where: any = {};
    if (userRole === "sales_user") {
      where.createdBy = req.user?.username;
    }
    const orders = await prisma.order.findMany({
      where: Object.keys(where).length ? where : undefined,
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            allocations: { include: { batch: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Attach sales rep (employee) name from createdBy username
    const usernames = [
      ...new Set(orders.map((o) => o.createdBy).filter(Boolean)),
    ] as string[];
    const users = (await prisma.user.findMany({
      where: { username: { in: usernames } },
      include: { employee: true },
    })) as any[];
    const userMap = new Map(users.map((u) => [u.username, u.employee]));
    const ordersWithSalesRep = orders.map((order) => ({
      ...order,
      salesRep: order.createdBy ? userMap.get(order.createdBy) : null,
    }));

    res.json(ordersWithSalesRep);
  } catch (err: any) {
    console.error("Get orders error:", err);
    res.status(500).json({ error: err.message || "Failed to fetch orders" });
  }
}

export async function getOrderById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            allocations: { include: { batch: true } },
          },
        },
        invoices: {
          select: { id: true, invoiceNumber: true, status: true, amount: true },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!order) return res.status(404).json({ error: "Order not found" });

    // Compute customer financial summary
    const overdueInvoices = order.customerId
      ? await prisma.invoice.findMany({
          where: {
            customerId: order.customerId,
            status: { not: "Void" },
            remainingPayment: { gt: 0 },
            paymentDate: { lt: new Date() },
          },
          select: { remainingPayment: true },
        })
      : [];
    const overdueAmount = overdueInvoices.reduce(
      (s, inv) => s + inv.remainingPayment,
      0,
    );

    // Attach sales rep (employee) from createdBy username
    let salesRep = null;
    if (order.createdBy) {
      const user = await prisma.user.findUnique({
        where: { username: order.createdBy },
        include: { employee: true },
      });
      salesRep = user?.employee || null;
    }

    const invoice = order.invoices?.[0] ?? null;
    res.json({ ...order, customerSummary: { overdueAmount }, salesRep, invoice });
  } catch (err: any) {
    console.error("Get order error:", err);
    res.status(500).json({ error: err.message || "Failed to fetch order" });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    let { customerId, salesType, items } = req.body;

    items = items.filter((i: any) => parseInt(i.quantity) > 0 || parseFloat(i.price) > 0);

    for (const item of items) {
      const productId = parseInt(item.productId);
      const qty = parseInt(item.quantity);
      const available = await getAvailableStock(productId);
      if (available < qty) {
        const product = await prisma.product.findUnique({
          where: { id: productId },
        });
        return res.status(400).json({
          error: `Insufficient available stock for ${product?.name || "product"}. Available: ${available}, Required: ${qty}`,
        });
      }
    }

    const totalAmount = items.reduce(
      (sum: number, i: any) => sum + parseFloat(i.price) * parseInt(i.quantity),
      0,
    );

    const orderNumber = `ORD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;

    const order = await prisma.order.create({
      data: {
        orderNumber,
        customerId: parseInt(customerId),
        salesType: salesType || "Credit",
        totalAmount,
        createdBy: req.user?.username || "System",
        items: {
          create: items.map((item: any) => ({
            productId: parseInt(item.productId),
            quantity: parseInt(item.quantity),
            price: parseFloat(item.price) || 0,
          })),
        },
      },
      include: {
        customer: true,
        items: { include: { product: true } },
      },
    });

    notifyOrderPending(order.id).catch((err) =>
      console.error("Failed to send order notification:", err),
    );
    res.status(201).json(order);
  } catch (err: any) {
    console.error("Create order error:", err);
    res.status(500).json({ error: err.message || "Failed to create order" });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    let { customerId, salesType, items } = req.body;

    items = items.filter((i: any) => parseInt(i.quantity) > 0 || parseFloat(i.price) > 0);

    const existing = await prisma.order.findUnique({
      where: { id },
      include: { items: { include: { allocations: true } } },
    });
    if (!existing) return res.status(404).json({ error: "Order not found" });

    const editableStatuses = ["Pending", "Rejected"];
    if (!editableStatuses.includes(existing.status)) {
      return res.status(400).json({
        error: `Only Pending or Rejected orders can be edited. Current status: ${existing.status}`,
      });
    }

    const username = req.user?.username || "";
    const userRole = (req.user?.role || "").toLowerCase();
    const isAdmin = userRole === "admin" || userRole === "administrator";
    if (!isAdmin && existing.createdBy && existing.createdBy !== username) {
      return res.status(403).json({
        error: "Only the order creator can edit or resubmit this order.",
      });
    }

    const totalAmount = items.reduce(
      (sum: number, i: any) => sum + parseFloat(i.price) * parseInt(i.quantity),
      0,
    );

    const wasRejected = existing.status === "Rejected";
    const updated = await prisma.$transaction(async (tx) => {
      // Stock check inside the transaction so it's consistent with the item re-create
      for (const item of items) {
        const productId = parseInt(item.productId);
        const qty = parseInt(item.quantity);
        const available = await getAvailableStockTx(tx, productId);
        if (available < qty) {
          const product = await tx.product.findUnique({ where: { id: productId } });
          throw new Error(
            `Insufficient available stock for ${product?.name || "product"}. Available: ${available}, Required: ${qty}`,
          );
        }
      }

      await tx.orderItem.deleteMany({ where: { orderId: id } });

      const orderUpdate: any = {
        customerId: parseInt(customerId),
        salesType: salesType || "Credit",
        totalAmount,
        items: {
          create: items.map((item: any) => ({
            productId: parseInt(item.productId),
            quantity: parseInt(item.quantity),
            price: parseFloat(item.price) || 0,
          })),
        },
      };

      if (wasRejected) {
        orderUpdate.status = "Pending";
        orderUpdate.rejectedBy = null;
        orderUpdate.rejectReason = null;
        orderUpdate.managerApprovedBy = null;
        orderUpdate.managerApprovedAt = null;
        orderUpdate.financeApprovedBy = null;
        orderUpdate.storeConfirmedBy = null;
        orderUpdate.cashierConfirmedBy = null;
      }

      return tx.order.update({
        where: { id },
        data: orderUpdate,
        include: {
          customer: true,
          items: { include: { product: true } },
        },
      });
    });

    if (wasRejected) {
      notifyOrderPending(updated.id).catch((err) =>
        console.error("Failed to send resubmit notification:", err),
      );
    }

    res.json(updated);
  } catch (err: any) {
    console.error("Update order error:", err);
    res.status(500).json({ error: err.message || "Failed to update order" });
  }
}

export async function managerApprove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { username } = req.body;

    const order = await prisma.order.findUnique({
      where: { id },
      include: { items: { include: { product: true } } },
    });

    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status !== "Finance_Approved")
      return res
        .status(400)
        .json({ error: "Order must be Finance_Approved first" });

    // Check stock availability BEFORE starting transaction (avoids SQL Server lock conflicts)
    for (const item of order.items) {
      const available = await getAvailableStock(item.productId);
      if (available < item.quantity) {
        return res.status(400).json({
          error: `Insufficient available stock for ${item.product.name}. Available: ${available}, Required: ${item.quantity}`,
        });
      }
    }

    await prisma.$transaction(
      async (tx) => {
        const txStart = Date.now();

        console.log("==================================================");
        console.log(`[${order.orderNumber}] TRANSACTION START`);
        console.log(
          `[${order.orderNumber}] Started at: ${new Date().toISOString()}`,
        );
        console.log("==================================================");

        // Pre-fetch all batches for all products in a single query
        const productIds = order.items.map((i) => i.productId);
        const allBatches = await tx.batch.findMany({
          where: { productId: { in: productIds } },
          orderBy: [{ expiryDate: "asc" }, { receivedDate: "asc" }],
        });

        // Group batches by productId
        const batchesByProduct = new Map<number, typeof allBatches>();
        for (const batch of allBatches) {
          const list = batchesByProduct.get(batch.productId) || [];
          list.push(batch);
          batchesByProduct.set(batch.productId, list);
        }

        // Build all allocations and updates in memory first
        const batchUpdates: { id: number; increment: number }[] = [];
        const allocationCreates: {
          orderItemId: number;
          batchId: number;
          quantity: number;
        }[] = [];
        const failedAllocations: {
          name: string;
          needed: number;
          allocated: number;
        }[] = [];

        for (const item of order.items) {
          const batches = batchesByProduct.get(item.productId) || [];
          let remaining = item.quantity;
          let allocated = 0;

          for (const batch of batches) {
            if (remaining <= 0) break;
            const avail = batch.quantity - batch.reservedQuantity;
            if (avail <= 0) continue;
            const take = Math.min(avail, remaining);

            batchUpdates.push({ id: batch.id, increment: take });
            allocationCreates.push({
              orderItemId: item.id,
              batchId: batch.id,
              quantity: take,
            });
            remaining -= take;
            allocated += take;
          }

          if (remaining > 0) {
            failedAllocations.push({
              name: item.product.name,
              needed: item.quantity,
              allocated,
            });
          }
        }

        if (failedAllocations.length > 0) {
          const details = failedAllocations
            .map(
              (f) => `${f.name} (needed ${f.needed}, allocated ${f.allocated})`,
            )
            .join("; ");
          throw new Error(`Insufficient available stock for: ${details}`);
        }

        // Execute batch updates in parallel
        await Promise.all(
          batchUpdates.map((u) =>
            tx.batch.update({
              where: { id: u.id },
              data: { reservedQuantity: { increment: u.increment } },
            }),
          ),
        );

        // Guard against concurrent over-reservation: re-read and verify after increments
        const verifyBatches = await tx.batch.findMany({
          where: { id: { in: batchUpdates.map((u) => u.id) } },
          select: { id: true, quantity: true, reservedQuantity: true },
        });
        for (const b of verifyBatches) {
          if (b.reservedQuantity > b.quantity) {
            throw new Error(
              `Stock overcommitted on batch ${b.id}: reserved ${b.reservedQuantity} exceeds quantity ${b.quantity}. Another order took this stock simultaneously — please retry.`
            );
          }
        }

        // Execute allocation creates in parallel
        await Promise.all(
          allocationCreates.map((a) =>
            tx.orderItemAllocation.create({
              data: {
                orderItemId: a.orderItemId,
                batchId: a.batchId,
                quantity: a.quantity,
              },
            }),
          ),
        );

        await tx.order.update({
          where: { id },
          data: {
            status: "Manager_Approved",
            managerApprovedBy: username || req.user?.username || "System",
            managerApprovedAt: new Date(),
          },
        });

        console.log(
          `[${order.orderNumber}] TRANSACTION COMPLETED in ${Date.now() - txStart}ms`,
        );
        console.log("==================================================");
      },
      {
        maxWait: 30000,
        timeout: 60000,
      },
    );

    notifyOrderManagerApproved(
      order.id,
      username || req.user?.username || "Manager",
    ).catch((err) =>
      console.error("Failed to send approval notification:", err),
    );

    const updated = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            allocations: { include: { batch: true } },
          },
        },
      },
    });

    res.json(updated);
  } catch (err: any) {
    console.error(
      `[Order #${req.params.id}] Manager approve FAILED:`,
      err?.message || err,
    );
    console.error(
      "Full error object:",
      JSON.stringify(err, Object.getOwnPropertyNames(err)),
    );
    if (err.message?.startsWith("Insufficient")) {
      return res.status(400).json({ error: err.message });
    }
    res.status(500).json({ error: err.message || "Failed to approve order" });
  }
}

export async function customerConfirm(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const reqUsername = req.user?.username;
    if (!reqUsername) return res.status(401).json({ error: "Unauthenticated" });

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Order not found" });
    if (existing.status !== "Pending")
      return res.status(400).json({ error: "Order must be Pending to confirm" });
    if (existing.createdBy && existing.createdBy !== reqUsername) {
      return res.status(403).json({ error: "Only the user who created this order can confirm it" });
    }

    const order = await prisma.order.update({
      where: { id },
      data: {
        status: "Customer_Confirmed",
        customerConfirmedBy: reqUsername,
        customerConfirmedAt: new Date(),
      },
    });
    res.json(order);
  } catch (err: any) {
    console.error("Customer confirm error:", err);
    res.status(500).json({ error: err.message || "Failed to confirm order" });
  }
}

export async function approve(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { username } = req.body;

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: "Order not found" });
    if (existing.status !== "Customer_Confirmed")
      return res.status(400).json({ error: "Order must be Customer Confirmed before Finance approval" });

    const order = await prisma.order.update({
      where: { id },
      data: {
        status: "Finance_Approved",
        financeApprovedBy: username || req.user?.username || "System",
        financeApprovedAt: new Date(),
      },
    });

    notifyOrderFinanceApproved(
      order.id,
      username || req.user?.username || "Finance",
    ).catch((err) =>
      console.error("Failed to send approval notification:", err),
    );
    res.json(order);
  } catch (err: any) {
    console.error("Finance approve error:", err);
    res.status(500).json({ error: err.message || "Failed to approve order" });
  }
}

export async function confirm(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { username, invoiceNumber, invoiceDate, salesType, includeWithhold, fsNumber, crv } = req.body;

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: { include: { product: true, allocations: { include: { batch: true } } } },
      },
    });

    if (!order) return res.status(404).json({ error: "Order not found" });
    if (order.status !== "Store_Confirmed")
      return res.status(400).json({ error: "Order must be Store_Confirmed first" });

    for (const item of order.items) {
      const totalAllocated = item.allocations.reduce((sum, a) => sum + a.quantity, 0);
      if (totalAllocated < item.quantity)
        return res.status(400).json({ error: `Not enough allocation for product ${item.product.name}` });
    }

    let salesRepId: number | null = null;
    if (order.createdBy) {
      const user = await prisma.user.findFirst({ where: { username: order.createdBy } });
      if (user?.employeeId) salesRepId = user.employeeId;
    }

    const confirmedBy = username || req.user?.username || 'System';
    const resolvedInvoiceNumber = invoiceNumber || `INV-${order.orderNumber}`;

    const result = await prisma.$transaction(async (tx) => {
      // Deduct physical stock and clear reservations atomically
      await Promise.all(
        order.items.flatMap((item) =>
          item.allocations.map((alloc) =>
            tx.batch.update({
              where: { id: alloc.batchId },
              data: { quantity: { decrement: alloc.quantity }, reservedQuantity: { decrement: alloc.quantity } },
            }),
          ),
        ),
      );

      // Audit trail: one record per batch allocation so the adjustment log reflects exactly
      // which batch lost how many units and why (order invoiced).
      await tx.inventoryAdjustment.createMany({
        data: order.items.flatMap((item) =>
          item.allocations.map((alloc) => ({
            productId: item.productId,
            batchId: alloc.batchId,
            adjustmentType: 'Reduction',
            quantityChanged: alloc.quantity,
            reason: `Order ${order.orderNumber} invoiced — ${resolvedInvoiceNumber}`,
            adjustedBy: confirmedBy,
          }))
        ),
      });

      const updatedOrder = await tx.order.update({
        where: { id },
        data: { status: "Completed", cashierConfirmedBy: username || req.user?.username || "System" },
      });

      let computedWithhold = 0;
      if (includeWithhold) {
        const settings = await tx.systemSettings.findFirst();
        if (settings) computedWithhold = (settings.withholdPercent / 100) * order.totalAmount;
      }
      const computedRemaining = order.totalAmount - computedWithhold;

      const baseDate = invoiceDate ? new Date(invoiceDate) : new Date();
      const valSalesType = salesType || order.salesType || "Credit";
      const computedPaymentDate = new Date(baseDate);
      if (valSalesType === "Credit") {
        computedPaymentDate.setDate(computedPaymentDate.getDate() + (order.customer?.waitDays || 30));
      } else {
        computedPaymentDate.setDate(computedPaymentDate.getDate() + 3);
      }

      const newInvoice = await tx.invoice.create({
        data: {
          customerId: order.customerId,
          invoiceNumber: resolvedInvoiceNumber,
          invoiceDate: baseDate,
          salesRepId,
          salesType: valSalesType,
          amount: order.totalAmount,
          paymentDate: computedPaymentDate,
          totalPayed: 0,
          uncollectedPayment: 0,
          remainingPayment: computedRemaining,
          status: "Active",
          includeWithhold: Boolean(includeWithhold),
          fsNumber: fsNumber || null,
          withhold: computedWithhold,
          crv: crv || null,
          orderId: id,
        },
      });

      await tx.customerLedger.create({
        data: {
          customerId: order.customerId,
          date: baseDate,
          type: "sale",
          description: `Sales Order ${order.orderNumber || `#${order.id}`} confirmed — Invoice ${newInvoice.invoiceNumber}`,
          debit: computedRemaining,
          credit: 0,
          invoiceId: newInvoice.id,
        },
      });

      if (order.customer) {
        await tx.customer.update({
          where: { id: order.customerId },
          data: {
            totalPurchase: { increment: order.totalAmount },
            totalCredit: valSalesType === "Credit" ? { increment: computedRemaining } : undefined,
            balance: { increment: computedRemaining },
          },
        });
      }

      return { order: updatedOrder, invoice: newInvoice };
    });

    notifyOrderCompleted(id, username || req.user?.username || "Cashier").catch((err) =>
      console.error("Failed to send completion notification:", err),
    );
    res.json(result);
  } catch (err: any) {
    console.error(`Confirm order #${req.params.id} error:`, err?.message || err);
    if (err.message?.startsWith("Insufficient"))
      return res.status(400).json({ error: err.message });
    res.status(500).json({ error: err.message || "Failed to confirm order" });
  }
}

// confirmWithInvoice is kept for backwards compatibility — delegates to confirm
export const confirmWithInvoice = confirm;

export async function storeConfirm(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { allocations, username } = req.body;

    const existing = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            allocations: true,
          },
        },
      },
    });
    if (!existing) return res.status(404).json({ error: "Order not found" });
    if (existing.status !== "Manager_Approved")
      return res
        .status(400)
        .json({ error: "Order must be Manager_Approved first" });

    // Validate that each order item is fully and exactly covered by the submitted allocations
    for (const item of existing.items) {
      const itemAllocTotal = (allocations as any[])
        .filter((a) => a.orderItemId === item.id)
        .reduce((sum: number, a: any) => sum + Number(a.quantity), 0);
      if (itemAllocTotal !== item.quantity) {
        return res.status(400).json({
          error: `Allocation mismatch for item ${item.id}: order requires ${item.quantity} units but ${itemAllocTotal} were allocated.`,
        });
      }
    }

    await prisma.$transaction(async (tx) => {
      // 1. Validate new allocations FIRST (reads current live state).
      //    Account for the reservations we are about to release from the same batches
      //    so that a store re-allocation within the same batches is not falsely rejected.
      const releasingByBatch = new Map<number, number>();
      for (const item of existing.items) {
        for (const alloc of item.allocations) {
          releasingByBatch.set(alloc.batchId, (releasingByBatch.get(alloc.batchId) || 0) + alloc.quantity);
        }
      }

      for (const alloc of allocations) {
        const batch = await tx.batch.findUnique({ where: { id: alloc.batchId } });
        if (!batch) throw new Error(`Batch ${alloc.batchId} not found`);
        const currentAvail = batch.quantity - batch.reservedQuantity;
        const releasing = releasingByBatch.get(alloc.batchId) || 0;
        if (currentAvail + releasing < alloc.quantity) {
          throw new Error(
            `Insufficient available stock in batch ${alloc.batchId}. Available (after releasing old reservations): ${currentAvail + releasing}, Required: ${alloc.quantity}`,
          );
        }
      }

      // 2. Now safe to release old allocations
      for (const item of existing.items) {
        for (const alloc of item.allocations) {
          await tx.batch.update({
            where: { id: alloc.batchId },
            data: { reservedQuantity: { decrement: alloc.quantity } },
          });
          await tx.orderItemAllocation.delete({ where: { id: alloc.id } });
        }
      }

      // 3. Apply store's chosen allocations (already validated above)
      for (const alloc of allocations) {
        await tx.batch.update({
          where: { id: alloc.batchId },
          data: { reservedQuantity: { increment: alloc.quantity } },
        });

        await tx.orderItemAllocation.create({
          data: {
            orderItemId: alloc.orderItemId,
            batchId: alloc.batchId,
            quantity: alloc.quantity,
          },
        });
      }

      await tx.order.update({
        where: { id },
        data: {
          status: "Store_Confirmed",
          storeConfirmedBy: username || req.user?.username || "System",
        },
      });
    });

    notifyOrderStoreConfirmed(
      id,
      username || req.user?.username || "Store",
    ).catch((err) =>
      console.error("Failed to send store confirmation notification:", err),
    );

    const updated = await prisma.order.findUnique({
      where: { id },
      include: {
        customer: true,
        items: {
          include: {
            product: true,
            allocations: { include: { batch: true } },
          },
        },
      },
    });

    res.json(updated);
  } catch (err: any) {
    console.error("Store confirm error:", err);
    res
      .status(500)
      .json({ error: err.message || "Failed to store confirm order" });
  }
}

export async function rejectOrder(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const { reason } = req.body;

    const existing = await prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: { allocations: true },
        },
      },
    });
    if (!existing) return res.status(404).json({ error: "Order not found" });
    if (existing.status === "Completed")
      return res.status(400).json({ error: "Cannot reject a completed order" });

    // Role-based authorization: only the appropriate approver can decline at each stage
    const userRole = req.user?.role?.toLowerCase() || "";
    const isAdmin = userRole === "admin" || userRole === "administrator";
    const isManager = userRole === "manager" || isAdmin;
    const isFinance = userRole === "finance" || isAdmin;

    if ((existing.status === "Pending" || existing.status === "Customer_Confirmed") && !isFinance) {
      return res
        .status(403)
        .json({ error: "Only a Finance user can decline this order." });
    }
    if (existing.status === "Finance_Approved" && !isManager) {
      return res.status(403).json({
        error: "Only a Manager can decline a Finance-approved order.",
      });
    }
    if (existing.status === "Manager_Approved" && !isManager) {
      return res
        .status(403)
        .json({ error: "Only Manager can decline a Manager-approved order." });
    }

    await prisma.$transaction(async (tx) => {
      // Release all batch reservations back to inventory
      const batchUpdates = existing.items.flatMap((item: any) =>
        item.allocations.map((alloc: any) => ({
          id: alloc.batchId,
          qty: alloc.quantity,
        })),
      );
      const allocationDeletes = existing.items.flatMap((item: any) =>
        item.allocations.map((alloc: any) => alloc.id),
      );

      // Run batch decrements and allocation deletes in parallel
      await Promise.all([
        ...batchUpdates.map((u: any) =>
          tx.batch.update({
            where: { id: u.id },
            data: { reservedQuantity: { decrement: u.qty } },
          }),
        ),
        ...allocationDeletes.map((aid: number) =>
          tx.orderItemAllocation.delete({ where: { id: aid } }),
        ),
      ]);

      await tx.order.update({
        where: { id },
        data: {
          status: "Rejected",
          rejectedBy: req.user?.username || "System",
          rejectReason: reason || null,
        },
      });
    });

    notifyOrderRejected(
      id,
      req.user?.username || "System",
      reason,
      existing.status,
    ).catch((err) =>
      console.error("Failed to send rejection notification:", err),
    );

    const updated = await prisma.order.findUnique({ where: { id } });
    res.json(updated);
  } catch (err: any) {
    console.error("Reject order error:", err);
    res.status(500).json({ error: err.message || "Failed to reject order" });
  }
}

export async function getDashboardStats(
  req: AuthenticatedRequest,
  res: Response,
) {
  try {
    const userRole = req.user?.role?.toLowerCase();
    const isSalesUser = userRole === "sales_user";

    let where: any = {};
    if (isSalesUser) {
      const employee = await prisma.employee.findFirst({
        where: { users: { some: { id: req.user?.userId } } },
      });
      if (employee) where.createdBy = req.user?.username;
      else
        return res.json({
          totalOrders: 0,
          byStatus: [],
          bySalesType: [],
          monthlyTrend: [],
          topCustomers: [],
          recentOrders: [],
          pendingApproval: 0,
          pendingFinance: 0,
          todayOrders: { count: 0, total: 0 },
          totalOrderValue: 0,
        });
    }

    const orders = await prisma.order.findMany({
      where,
      include: { customer: true, items: { include: { product: true } } },
      orderBy: { createdAt: "desc" },
    });

    const totalOrders = orders.length;
    const totalOrderValue = orders.reduce(
      (s, o) => s + (o.totalAmount || 0),
      0,
    );

    const byStatusMap: Record<string, number> = {};
    const bySalesTypeMap: Record<string, { count: number; total: number }> = {};
    for (const o of orders) {
      byStatusMap[o.status] = (byStatusMap[o.status] || 0) + 1;
      if (!bySalesTypeMap[o.salesType])
        bySalesTypeMap[o.salesType] = { count: 0, total: 0 };
      bySalesTypeMap[o.salesType].count++;
      bySalesTypeMap[o.salesType].total += o.totalAmount || 0;
    }
    const byStatus = Object.entries(byStatusMap).map(([status, count]) => ({
      status,
      count,
    }));
    const bySalesType = Object.entries(bySalesTypeMap).map(([type, data]) => ({
      type,
      ...data,
    }));

    const now = new Date();
    const monthlyTrend = [];
    for (let m = 11; m >= 0; m--) {
      const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
      const start = new Date(d.getFullYear(), d.getMonth(), 1);
      const end = new Date(
        d.getFullYear(),
        d.getMonth() + 1,
        0,
        23,
        59,
        59,
        999,
      );
      const monthOrders = orders.filter((o) => {
        const c = new Date(o.createdAt);
        return c >= start && c <= end;
      });
      monthlyTrend.push({
        month: start.toLocaleString("default", {
          month: "short",
          year: "2-digit",
        }),
        count: monthOrders.length,
        total: monthOrders.reduce((s, o) => s + (o.totalAmount || 0), 0),
      });
    }

    const customerMap: Record<
      number,
      { name: string; count: number; total: number }
    > = {};
    for (const o of orders) {
      if (!o.customer) continue;
      if (!customerMap[o.customer.id]) {
        customerMap[o.customer.id] = {
          name: o.customer.customerName,
          count: 0,
          total: 0,
        };
      }
      customerMap[o.customer.id].count++;
      customerMap[o.customer.id].total += o.totalAmount || 0;
    }
    const topCustomers = Object.values(customerMap)
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const todayStart = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      0,
      0,
      0,
      0,
    );
    const todayEnd = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      23,
      59,
      59,
      999,
    );
    const todayOrdersList = orders.filter((o) => {
      const c = new Date(o.createdAt);
      return c >= todayStart && c <= todayEnd;
    });

    const recentOrders = orders.slice(0, 10).map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      customerName: o.customer?.customerName || "Unknown",
      totalAmount: o.totalAmount,
      status: o.status,
      salesType: o.salesType,
      createdBy: o.createdBy,
      createdAt: o.createdAt,
    }));

    const pendingApproval =
      userRole === "finance" || userRole === "admin"
        ? orders.filter((o) => o.status === "Customer_Confirmed").length
        : 0;
    const pendingFinance =
      userRole === "manager" || userRole === "admin"
        ? orders.filter((o) => o.status === "Finance_Approved").length
        : 0;

    res.json({
      totalOrders,
      totalOrderValue,
      byStatus,
      bySalesType,
      monthlyTrend,
      topCustomers,
      recentOrders,
      todayOrders: {
        count: todayOrdersList.length,
        total: todayOrdersList.reduce((s, o) => s + (o.totalAmount || 0), 0),
      },
      pendingApproval,
      pendingFinance,
    });
  } catch (err: any) {
    console.error("Dashboard stats error:", err);
    res
      .status(500)
      .json({ error: err.message || "Failed to fetch order dashboard stats" });
  }
}
