import { Response } from 'express';
import prisma from '../config/database';
import { AuthenticatedRequest } from '../middleware/request';

export async function getAll(req: AuthenticatedRequest, res: Response) {
  try {
    const employees = await prisma.employee.findMany({
      include: {
        department: true,
        customers: {
          select: {
            id: true,
            customerName: true,
            balance: true,
            totalPurchase: true,
            totalPayed: true
          }
        },
        invoices: {
          select: {
            id: true,
            invoiceNumber: true,
            amount: true,
            remainingPayment: true,
            totalPayed: true,
            status: true,
            createdAt: true,
            paymentDate: true,
            salesType: true
          }
        }
      },
      orderBy: { id: 'desc' }
    });
    res.json(employees);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch employees' });
  }
}

export async function getStats(req: AuthenticatedRequest, res: Response) {
  try {
    const employees = await prisma.employee.findMany({
      include: {
        department: true,
        customers: {
          select: {
            id: true,
            customerName: true,
            balance: true,
            totalPurchase: true,
            totalPayed: true,
            uncollectedCheque: true,
            bouncedCheques: true
          }
        },
        invoices: {
          select: {
            id: true,
            amount: true,
            remainingPayment: true,
            totalPayed: true,
            status: true,
            createdAt: true,
            paymentDate: true,
            salesType: true
          }
        },
        users: {
          select: {
            id: true,
            username: true,
            role: true
          }
        }
      }
    });

    const departments = await prisma.department.findMany({
      include: { _count: { select: { employees: true } } }
    });

    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    const enriched = employees.map(emp => {
      const customerCount = emp.customers.length;
      const totalSales = emp.invoices.reduce((s, inv) => s + (inv.amount || 0), 0);
      const totalCollected = emp.invoices.reduce((s, inv) => s + (inv.totalPayed || 0), 0);
      const totalOutstanding = emp.invoices.reduce((s, inv) => s + (inv.remainingPayment || 0), 0);
      const overdueInvoices = emp.invoices.filter(inv =>
        inv.remainingPayment > 0 && inv.paymentDate !== null && new Date(inv.paymentDate) < now && inv.status !== 'Paid' && inv.status !== 'Void'
      );
      const overdueAmount = overdueInvoices.reduce((s, inv) => s + inv.remainingPayment, 0);
      const thisMonthInvoices = emp.invoices.filter(inv => new Date(inv.createdAt) >= thisMonthStart);
      const thisMonthSales = thisMonthInvoices.reduce((s, inv) => s + (inv.amount || 0), 0);
      const lastMonthInvoices = emp.invoices.filter(inv => {
        const d = new Date(inv.createdAt);
        return d >= lastMonthStart && d <= lastMonthEnd;
      });
      const lastMonthSales = lastMonthInvoices.reduce((s, inv) => s + (inv.amount || 0), 0);
      const customerBalance = emp.customers.reduce((s, c) => s + (c.balance || 0), 0);
      const customerPurchase = emp.customers.reduce((s, c) => s + (c.totalPurchase || 0), 0);

      return {
        id: emp.id,
        firstName: emp.firstName,
        middleName: emp.middleName,
        lastName: emp.lastName,
        idNumber: emp.idNumber,
        department: emp.department,
        customerCount,
        invoiceCount: emp.invoices.length,
        totalSales,
        totalCollected,
        totalOutstanding,
        overdueAmount,
        overdueInvoiceCount: overdueInvoices.length,
        thisMonthSales,
        lastMonthSales,
        monthOverMonth: lastMonthSales > 0 ? ((thisMonthSales - lastMonthSales) / lastMonthSales) * 100 : (thisMonthSales > 0 ? 100 : 0),
        customerBalance,
        customerPurchase,
        hasLogin: emp.users.length > 0,
        loginRole: emp.users[0]?.role || null,
        loginUsername: emp.users[0]?.username || null,
        collectionRate: totalSales > 0 ? (totalCollected / totalSales) * 100 : 0
      };
    });

    res.json({
      employees: enriched,
      departments: departments.map(d => ({
        id: d.id,
        departmentName: d.departmentName,
        employeeCount: d._count.employees
      })),
      totals: {
        totalEmployees: employees.length,
        totalCustomers: enriched.reduce((s, e) => s + e.customerCount, 0),
        totalSales: enriched.reduce((s, e) => s + e.totalSales, 0),
        totalCollected: enriched.reduce((s, e) => s + e.totalCollected, 0),
        totalOutstanding: enriched.reduce((s, e) => s + e.totalOutstanding, 0),
        totalOverdue: enriched.reduce((s, e) => s + e.overdueAmount, 0),
        employeesWithLogins: enriched.filter(e => e.hasLogin).length
      }
    });
  } catch (err) {
    console.error('Employee stats error:', err);
    res.status(500).json({ error: 'Failed to fetch employee stats' });
  }
}

export async function getById(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const employee = await prisma.employee.findUnique({
      where: { id },
      include: { department: true }
    });
    if (!employee) return res.status(404).json({ error: 'Employee not found' });
    res.json(employee);
  } catch (err) {
    res.status(500).json({ error: 'Failed to fetch employee' });
  }
}

export async function create(req: AuthenticatedRequest, res: Response) {
  try {
    const { firstName, middleName, lastName, idNumber, departmentId } = req.body;
    if (!firstName) return res.status(400).json({ error: 'First name is required' });
    if (!lastName) return res.status(400).json({ error: 'Last name is required' });
    if (!idNumber) return res.status(400).json({ error: 'ID number is required' });
    if (!departmentId) return res.status(400).json({ error: 'Department ID is required' });

    const newEmployee = await prisma.employee.create({
      data: {
        firstName,
        middleName: middleName || '',
        lastName,
        idNumber,
        departmentId: parseInt(departmentId as string)
      }
    });
    res.status(201).json(newEmployee);
  } catch (err) {
    res.status(500).json({ error: 'Failed to create employee' });
  }
}

export async function update(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Employee not found' });

    const { firstName, middleName, lastName, idNumber, departmentId } = req.body;
    const data: any = {};
    if (firstName !== undefined) data.firstName = firstName;
    if (middleName !== undefined) data.middleName = middleName;
    if (lastName !== undefined) data.lastName = lastName;
    if (idNumber !== undefined) data.idNumber = idNumber;
    if (departmentId !== undefined) data.departmentId = parseInt(departmentId as string);

    const updated = await prisma.employee.update({ where: { id }, data });
    res.json(updated);
  } catch (err) {
    res.status(500).json({ error: 'Failed to update employee' });
  }
}

export async function remove(req: AuthenticatedRequest, res: Response) {
  try {
    const id = parseInt(req.params.id as string);
    const existing = await prisma.employee.findUnique({ where: { id } });
    if (!existing) return res.status(404).json({ error: 'Employee not found' });
    await prisma.employee.delete({ where: { id } });
    res.json({ message: 'Employee deleted' });
  } catch (err) {
    res.status(500).json({ error: 'Failed to delete employee' });
  }
}
