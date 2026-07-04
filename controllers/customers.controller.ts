import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const includeParam = req.query.include as string | undefined;
    const includeInvoices = includeParam === 'invoices';

    // Get all customers, no filter by salesRepId
    const customers = await prisma.customer.findMany({
      orderBy: { id: 'desc' },
      include: {
        salesRep: true,
        ...(includeInvoices ? { invoices: { include: { payments: true, salesRep: true }, orderBy: { id: 'desc' } } } : {})
      }
    });
    res.json(customers);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        salesRep: true,
        invoices: {
          include: { payments: true, salesRep: true },
          orderBy: { id: 'desc' }
        },
        reminders: { where: { isResolved: false }, orderBy: { id: 'desc' } }
      }
    });
    if (!customer) return res.status(404).json({ error: 'Customer not found' });

    const payments = customer.invoices.flatMap(inv =>
      inv.payments.map(p => ({ ...p, invoiceNumber: inv.invoiceNumber }))
    );
    payments.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    res.json({ ...customer, payments });
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch customer' });
  }
}

const FINANCIAL_ROLES = ['admin', 'manager', 'finance'];

function canManageFinancials(role: string): boolean {
  return FINANCIAL_ROLES.includes(role?.toLowerCase());
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { customerName, tinNumber, address, phoneNumber, emailAddress, waitDays, salesRepId,
      balance, totalPurchase, totalPayed, totalCredit, totalCash, totalCashPayed, totalCreditPayed, uncollectedCheque, bouncedCheques } = req.body as Record<string, any>;
    if (!customerName) return res.status(400).json({ error: 'Customer name is required' });

    const userRole = req.user?.role?.toLowerCase();

    let assignedSalesRepId: number | null = null;
    if (userRole === 'sales_user') {
      const employee = await prisma.employee.findFirst({
        where: { users: { some: { id: req.user?.userId } } }
      });
      if (employee) {
        assignedSalesRepId = employee.id;
      } else {
        return res.status(400).json({ error: 'No employee profile linked to your account. Contact an admin.' });
      }
    } else {
      if (!salesRepId) {
        return res.status(400).json({ error: 'Sales representative is required' });
      }
      assignedSalesRepId = parseInt(String(salesRepId));
    }

    if (tinNumber) {
      const existing = await prisma.customer.findFirst({ where: { tinNumber } });
      if (existing) {
        return res.status(409).json({ error: 'A customer with this TIN number already exists' });
      }
    }

    const data: any = {
      customerName,
      tinNumber: tinNumber || null,
      address: address || null,
      phoneNumber: phoneNumber || null,
      emailAddress: emailAddress || null,
      waitDays: waitDays ? parseInt(String(waitDays)) : null,
      salesRepId: assignedSalesRepId,
    };

    if (canManageFinancials(userRole || '')) {
      data.balance = balance !== undefined ? Number(balance) : 0;
      data.totalPurchase = totalPurchase !== undefined ? Number(totalPurchase) : 0;
      data.totalPayed = totalPayed !== undefined ? Number(totalPayed) : 0;
      data.totalCredit = totalCredit !== undefined ? Number(totalCredit) : 0;
      data.totalCash = totalCash !== undefined ? Number(totalCash) : 0;
      data.totalCashPayed = totalCashPayed !== undefined ? Number(totalCashPayed) : 0;
      data.totalCreditPayed = totalCreditPayed !== undefined ? Number(totalCreditPayed) : 0;
      data.uncollectedCheque = uncollectedCheque !== undefined ? Number(uncollectedCheque) : 0;
      data.bouncedCheques = bouncedCheques !== undefined ? Number(bouncedCheques) : 0;
    } else {
      data.balance = 0; data.totalPurchase = 0; data.totalPayed = 0; data.totalCredit = 0; data.totalCash = 0;
      data.totalCashPayed = 0; data.totalCreditPayed = 0; data.uncollectedCheque = 0; data.bouncedCheques = 0;
    }

    const newCustomer = await prisma.customer.create({ data });
    res.status(201).json(newCustomer);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'A customer with this TIN number already exists' });
    }
    res.status(500).json({ error: 'Failed to create customer' });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Customer not found' });

    const userRole = req.user?.role?.toLowerCase();

    const { customerName, tinNumber, address, phoneNumber, emailAddress, waitDays, salesRepId, contactPerson, chatId, userName, licenceDate, expDate,
      balance, totalPurchase, totalPayed, totalCredit, totalCash, totalCashPayed, totalCreditPayed, uncollectedCheque, bouncedCheques } = req.body as Record<string, any>;
    const data: any = {};

    if (customerName !== undefined) data.customerName = customerName;
    if (tinNumber !== undefined) {
      if (tinNumber) {
        const duplicate = await prisma.customer.findFirst({
          where: { tinNumber, id: { not: id } }
        });
        if (duplicate) {
          return res.status(409).json({ error: 'A customer with this TIN number already exists' });
        }
      }
      data.tinNumber = tinNumber;
    }
    if (address !== undefined) data.address = address;
    if (phoneNumber !== undefined) data.phoneNumber = phoneNumber;
    if (emailAddress !== undefined) data.emailAddress = emailAddress;
    if (waitDays !== undefined) data.waitDays = waitDays ? parseInt(String(waitDays)) : null;

    if (userRole !== 'sales_user') {
      if (salesRepId !== undefined) data.salesRepId = salesRepId ? parseInt(String(salesRepId)) : null;
      if (contactPerson !== undefined) data.contactPerson = contactPerson;
      if (chatId !== undefined) data.chatId = chatId;
      if (userName !== undefined) data.userName = userName;
      if (licenceDate !== undefined) data.licenceDate = licenceDate || null;
      if (expDate !== undefined) data.expDate = expDate || null;
    }

    if (canManageFinancials(userRole || '')) {
      if (balance !== undefined) data.balance = Number(balance);
      if (totalPurchase !== undefined) data.totalPurchase = Number(totalPurchase);
      if (totalPayed !== undefined) data.totalPayed = Number(totalPayed);
      if (totalCredit !== undefined) data.totalCredit = Number(totalCredit);
      if (totalCash !== undefined) data.totalCash = Number(totalCash);
      if (totalCashPayed !== undefined) data.totalCashPayed = Number(totalCashPayed);
      if (totalCreditPayed !== undefined) data.totalCreditPayed = Number(totalCreditPayed);
      if (uncollectedCheque !== undefined) data.uncollectedCheque = Number(uncollectedCheque);
      if (bouncedCheques !== undefined) data.bouncedCheques = Number(bouncedCheques);
    }

    const updated = await prisma.customer.update({ where: { id }, data });
    res.json(updated);
  } catch (err: any) {
    if (err?.code === 'P2002') {
      return res.status(409).json({ error: 'A customer with this TIN number already exists' });
    }
    res.status(500).json({ error: 'Failed to update customer' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.customer.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Customer not found' });

    const invoices = await prisma.invoice.findMany({ where: { customerId: id } });
    if (invoices.length > 0) {
      return res.status(400).json({ error: 'Cannot delete customer with associated invoices' });
    }
    await prisma.customer.delete({ where: { id } });
    res.json({ message: 'Customer deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete customer' });
  }
}

export async function getLedger(req: any, res: any) {
  try {
    const id = parseInt(req.params.id);
    const entries = await prisma.customerLedger.findMany({
      where: { customerId: id },
      orderBy: { date: 'desc' },
      take: 500
    });
    res.json(entries);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
}
