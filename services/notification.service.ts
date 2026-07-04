import prisma from '../config/database';
import { sendPushToUser, sendPushToRole } from './push.service';

interface CreateNotificationInput {
  userId?: number | null;
  type: string;
  title: string;
  message: string;
  link?: string | null;
}

export async function createNotification(data: CreateNotificationInput) {
  return prisma.notification.create({ data });
}

export async function notifyLowStock(productId: number) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: { batches: true }
  });
  if (!product) return;
  const totalStock = product.batches.reduce((s, b) => s + b.quantity, 0);
  if (totalStock <= product.minStock) {
    const users = await prisma.user.findMany({
      where: { role: { in: ['admin', 'manager', 'store_user'] } }
    });
    for (const user of users) {
      await createNotification({
        userId: user.id,
        type: 'low_stock',
        title: 'Low Stock Alert',
        message: `${product.name} is low on stock (${totalStock} units, min: ${product.minStock})`,
        link: `/inventory/${productId}`
      });
    }
    sendPushToRole(['admin', 'manager', 'store_user'], {
      title: 'Low Stock Alert',
      body: `${product.name} is low on stock (${totalStock} units, min: ${product.minStock})`,
      tag: 'low-stock',
      link: `/inventory/${productId}`
    }).catch(() => {});
  }
}

export async function notifyPaymentCleared(paymentId: number) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { invoice: { include: { customer: true } } }
  });
  if (!payment || !payment.invoice) return;
  const users = await prisma.user.findMany({
    where: { role: { in: ['admin', 'manager', 'finance'] } }
  });
  for (const user of users) {
    await createNotification({
      userId: user.id,
      type: 'payment_cleared',
      title: 'Payment Cleared',
      message: `Cheque cleared for ${payment.invoice.invoiceNumber} — ${payment.invoice.customer?.customerName || 'Unknown'}`,
      link: `/invoices/${payment.invoice.id}`
    });
  }
  sendPushToRole(['admin', 'manager', 'finance'], {
    title: 'Payment Cleared',
    body: `Cheque cleared for ${payment.invoice.invoiceNumber}`,
    tag: 'payment-cleared',
    link: `/invoices/${payment.invoice.id}`
  }).catch(() => {});
}

export async function notifyOrderPending(orderId: number) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;
  const users = await prisma.user.findMany({
    where: { role: { in: ['admin', 'finance'] } }
  });
  for (const user of users) {
    await createNotification({
      userId: user.id,
      type: 'order_pending_approval',
      title: 'New Order Pending Approval',
      message: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} requires approval`,
      link: `/orders/${orderId}`
    });
  }
  sendPushToRole(['admin', 'finance'], {
    title: 'New Order Pending Approval',
    body: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} requires approval`,
    tag: `order-pending-${orderId}`,
    link: `/orders/${orderId}`
  }).catch(() => {});
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_pending_approval',
      title: 'Order Created — Pending Approval',
      message: `Order ${order.orderNumber} for ${order.customer?.customerName || 'Unknown'} (${order.totalAmount}) has been submitted for approval`,
      link: `/orders/${orderId}`
    });
    sendPushToUser(creator.id, {
      title: 'Order Created — Pending Approval',
      body: `Order ${order.orderNumber} for ${order.customer?.customerName || 'Unknown'} (${order.totalAmount}) has been submitted for approval`,
      tag: `order-pending-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }
}

export async function notifyOrderManagerApproved(orderId: number, approvedBy: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;
  const storeUsers = await prisma.user.findMany({
    where: { role: { in: ['admin', 'store_user'] } }
  });
  for (const user of storeUsers) {
    await createNotification({
      userId: user.id,
      type: 'order_manager_approved',
      title: 'Order Manager-Approved — Ready for Store',
      message: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} approved by ${approvedBy}, pending store confirmation`,
      link: `/orders/${orderId}`
    });
  }
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_manager_approved',
      title: 'Your Order Passed Manager Approval',
      message: `Order ${order.orderNumber} was approved by ${approvedBy} and sent to store`,
      link: `/orders/${orderId}`
    });
  }
  sendPushToRole(['admin', 'store_user'], {
    title: 'Order Manager-Approved — Ready for Store',
    body: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} approved by ${approvedBy}, pending store confirmation`,
    tag: `order-manager-approved-${orderId}`,
    link: `/orders/${orderId}`
  }).catch(() => {});
  if (creator) {
    sendPushToUser(creator.id, {
      title: 'Your Order Passed Manager Approval',
      body: `Order ${order.orderNumber} was approved by ${approvedBy} and sent to store`,
      tag: `order-manager-approved-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }
}

export async function notifyOrderFinanceApproved(orderId: number, approvedBy: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;
  const managerUsers = await prisma.user.findMany({
    where: { role: { in: ['admin', 'manager'] } }
  });
  for (const user of managerUsers) {
    await createNotification({
      userId: user.id,
      type: 'order_finance_approved',
      title: 'Order Finance-Approved — Manager Review Needed',
      message: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} approved by finance, pending manager approval`,
      link: `/orders/${orderId}`
    });
  }
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_finance_approved',
      title: 'Your Order Passed Finance Approval',
      message: `Order ${order.orderNumber} was approved by ${approvedBy} and sent to manager`,
      link: `/orders/${orderId}`
    });
  }
  sendPushToRole(['admin', 'manager'], {
    title: 'Order Finance-Approved — Manager Review Needed',
    body: `Order ${order.orderNumber} from ${order.customer?.customerName || 'Unknown'} approved by finance, pending manager approval`,
    tag: `order-finance-approved-${orderId}`,
    link: `/orders/${orderId}`
  }).catch(() => {});
  if (creator) {
    sendPushToUser(creator.id, {
      title: 'Your Order Passed Finance Approval',
      body: `Order ${order.orderNumber} was approved by ${approvedBy} and sent to manager`,
      tag: `order-finance-approved-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }
}

export async function notifyOrderStoreConfirmed(orderId: number, confirmedBy: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_store_confirmed',
      title: 'Your Order is Ready at Store',
      message: `Order ${order.orderNumber} has been prepared by ${confirmedBy} and is ready for pickup`,
      link: `/orders/${orderId}`
    });
    sendPushToUser(creator.id, {
      title: 'Your Order is Ready at Store',
      body: `Order ${order.orderNumber} has been prepared by ${confirmedBy} and is ready for pickup`,
      tag: `order-store-confirmed-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }
}

export async function notifyOrderCompleted(orderId: number, confirmedBy: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_completed',
      title: 'Order Completed',
      message: `Order ${order.orderNumber} was completed by ${confirmedBy}`,
      link: `/orders/${orderId}`
    });
    sendPushToUser(creator.id, {
      title: 'Order Completed',
      body: `Order ${order.orderNumber} was completed by ${confirmedBy}`,
      tag: `order-completed-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }
}

export async function notifyOrderRejected(orderId: number, rejectedBy: string, reason?: string, previousStatus?: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { customer: true }
  });
  if (!order) return;

  // Determine the context label based on the previous status
  const stageLabel =
    previousStatus === 'Manager_Approved' ? 'Manager-approved' :
    previousStatus === 'Finance_Approved' ? 'Finance-approved' :
    previousStatus === 'Pending' ? 'Pending' :
    previousStatus || order.status;
  const stockReleased = previousStatus === 'Manager_Approved' || previousStatus === 'Finance_Approved';

  const reasonText = reason ? `: ${reason}` : '';
  const stockNote = stockReleased ? ' Reserved stock has been released back to inventory.' : '';

  // Notify the order creator
  const creator = order.createdBy
    ? await prisma.user.findFirst({ where: { username: order.createdBy } })
    : null;
  if (creator) {
    await createNotification({
      userId: creator.id,
      type: 'order_rejected',
      title: `Order Declined (${stageLabel})`,
      message: `Order ${order.orderNumber} was declined at the ${stageLabel} stage by ${rejectedBy}${reasonText}.${stockNote}`,
      link: `/orders/${orderId}`
    });
    sendPushToUser(creator.id, {
      title: `Order Declined (${stageLabel})`,
      body: `Order ${order.orderNumber} was declined by ${rejectedBy}${reasonText}.${stockNote}`,
      tag: `order-rejected-${orderId}`,
      link: `/orders/${orderId}`
    }).catch(() => {});
  }

  // Notify other approvers (managers + finance) so they're aware of the decline decision
  const otherApprovers = await prisma.user.findMany({
    where: {
      role: { in: ['admin', 'manager', 'finance'] },
      username: { not: rejectedBy }
    }
  });
  for (const user of otherApprovers) {
    await createNotification({
      userId: user.id,
      type: 'order_rejected',
      title: `Order Declined (${stageLabel})`,
      message: `Order ${order.orderNumber} was declined at the ${stageLabel} stage by ${rejectedBy}${reasonText}.${stockNote}`,
      link: `/orders/${orderId}`
    });
  }
  sendPushToRole(['admin', 'manager', 'finance'], {
    title: `Order Declined (${stageLabel})`,
    body: `Order ${order.orderNumber} was declined by ${rejectedBy}${reasonText}.`,
    tag: `order-rejected-${orderId}`,
    link: `/orders/${orderId}`
  }).catch(() => {});
}

export async function checkExpiringProducts() {
  const settings = await prisma.systemSettings.findFirst();
  if (!settings) return;
  const threshold = settings.expiryNotificationDays;
  const target = new Date();
  target.setDate(target.getDate() + threshold);
  const batches = await prisma.batch.findMany({
    where: {
      expiryDate: {
        not: null,
        lte: target
      },
      quantity: { gt: 0 }
    },
    include: { product: true }
  });
  for (const batch of batches) {
    const existing = await prisma.notification.findFirst({
      where: {
        type: 'expiry_alert',
        message: { contains: batch.batchNumber, mode: 'insensitive' }
      }
    });
    if (existing) continue;
    const users = await prisma.user.findMany({
      where: { role: { in: ['admin', 'manager', 'store_user'] } }
    });
    for (const user of users) {
      await createNotification({
        userId: user.id,
        type: 'expiry_alert',
        title: 'Product Expiring Soon',
        message: `Batch ${batch.batchNumber} of ${batch.product.name} expires on ${batch.expiryDate?.toLocaleDateString()}`,
        link: `/inventory/${batch.productId}`
      });
    }
    sendPushToRole(['admin', 'manager', 'store_user'], {
      title: 'Product Expiring Soon',
      body: `Batch ${batch.batchNumber} of ${batch.product.name} expires on ${batch.expiryDate?.toLocaleDateString()}`,
      tag: `expiry-${batch.id}`,
      link: `/inventory/${batch.productId}`
    }).catch(() => {});
  }
}

export async function checkOverdueInvoices() {
  const overdueInvoices = await prisma.invoice.findMany({
    where: {
      remainingPayment: { gt: 0 },
      status: 'Active',
      paymentDate: { lt: new Date() }
    },
    include: { customer: true }
  });
  const users = await prisma.user.findMany({
    where: { role: { in: ['admin', 'manager', 'finance'] } }
  });
  for (const invoice of overdueInvoices) {
    if (!invoice.paymentDate) continue;
    const existing = await prisma.notification.findFirst({
      where: {
        type: 'invoice_overdue',
        message: { contains: invoice.invoiceNumber, mode: 'insensitive' }
      }
    });
    if (existing) continue;
    for (const user of users) {
      await createNotification({
        userId: user.id,
        type: 'invoice_overdue',
        title: 'Invoice Overdue',
        message: `Invoice ${invoice.invoiceNumber} (${invoice.customer?.customerName || 'Unknown'}) — ${invoice.remainingPayment} remaining`,
        link: `/invoices/${invoice.id}`
      });
    }
    sendPushToRole(['admin', 'manager', 'finance'], {
      title: 'Invoice Overdue',
      body: `Invoice ${invoice.invoiceNumber} (${invoice.customer?.customerName || 'Unknown'}) — ${invoice.remainingPayment} remaining`,
      tag: `invoice-overdue-${invoice.id}`,
      link: `/invoices/${invoice.id}`
    }).catch(() => {});
  }
}
