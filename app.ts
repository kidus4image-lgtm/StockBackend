import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes';
import customersRoutes from './routes/customers.routes';
import invoicesRoutes from './routes/invoices.routes';
import paymentsRoutes from './routes/payments.routes';
import employeesRoutes from './routes/employees.routes';
import usersRoutes from './routes/users.routes';
import dashboardRoutes from './routes/dashboard.routes';
import reportsRoutes from './routes/reports.routes';
import settingsRoutes from './routes/settings.routes';
import remindersRoutes from './routes/reminders.routes';
import importRoutes from './routes/import.routes';
import chatRoutes from './routes/chat.routes';
import searchRoutes from './routes/search.routes';
import notificationsRoutes from './routes/notifications.routes';
import pushRoutes from './routes/push.routes';
import exportRoutes from './routes/export.routes';
import inventoryRoutes from './routes/inventory.routes';
import inventoryReportRoutes from './routes/inventory-reports.routes';
import ordersRoutes from './routes/orders.routes';
import banksRoutes from './routes/banks.routes';
import departmentsRoutes from './routes/departments.routes';
import sellerDashboardRoutes from './routes/seller-dashboard.routes';
import sellerReportsRoutes from './routes/seller-reports.routes';
import uploadRoutes from './routes/upload.routes';
import suppliersRoutes from './routes/suppliers.routes';
import purchaseOrdersRoutes from './routes/purchase-orders.routes';
import purchaseReceiptsRoutes from './routes/purchase-receipts.routes';
import syncRoutes from './routes/sync.routes';
import cashierDashboardRoutes from './routes/cashier-dashboard.routes';
import chequeCollectionReportsRoutes from './routes/cheque-collection-reports.routes';
import path from 'path';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1gb' }));
app.use(express.urlencoded({ limit: '1gb', extended: true }));

// Request logging middleware
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);

  const body = req.body;
  if (body && Object.keys(body).length > 0) {
    console.log('Request body:', JSON.stringify(body, (key, value) => {
      if (key === 'password' || key === 'passwordHash') return '***REDACTED***';
      return value;
    }, 2));
  }

  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/customers', customersRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/payments', paymentsRoutes);
app.use('/api/employees', employeesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/dashboard/seller', sellerDashboardRoutes);
app.use('/api/dashboard/cashier', cashierDashboardRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/reports/seller', sellerReportsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/reminders', remindersRoutes);
app.use('/api/import', importRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/export', exportRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/reports', inventoryReportRoutes);
app.use('/api/reports', chequeCollectionReportsRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/banks', banksRoutes);
app.use('/api/departments', departmentsRoutes);
app.use('/api/suppliers', suppliersRoutes);
app.use('/api/purchase-orders', purchaseOrdersRoutes);
app.use('/api/purchase-receipts', purchaseReceiptsRoutes);
app.use('/api/sync', syncRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

export default app;
