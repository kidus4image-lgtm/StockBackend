import app from './app';
import { PORT } from './config/env';
import { checkExpiringProducts, checkOverdueInvoices } from './services/notification.service';

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection:', reason);
});

const ONE_HOUR = 60 * 60 * 1000;

function startScheduledChecks() {
  checkExpiringProducts().catch(err => console.error('Expiry check failed:', err));
  checkOverdueInvoices().catch(err => console.error('Overdue check failed:', err));
  setInterval(() => {
    checkExpiringProducts().catch(err => console.error('Expiry check failed:', err));
    checkOverdueInvoices().catch(err => console.error('Overdue check failed:', err));
  }, ONE_HOUR);
}

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
  startScheduledChecks();
});
