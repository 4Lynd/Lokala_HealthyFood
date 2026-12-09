import { Hono } from 'hono';
import authRoute from './modules/auth/auth.route';
import packagesRoute from './modules/packages/packages.route';
import settingsRoute from './modules/settings/settings.route';
import addressRoute from './modules/address/address.route';
import ordersRoute from './modules/orders/orders.route';
import paymentsRoute from './modules/payments/payments.route';
import webhookRoute from './modules/payments/webhook.route';
import invoiceRoute from './modules/payments/invoice.route';
import refundsRoute from './modules/payments/refunds.route';
import chefRoute from './modules/chef/chef.route';
import assignmentsRoute from './modules/assignments/assignments.route';
import courierTripsRoute from './modules/courier/trips/trips.route';

const app = new Hono();

// Public health check endpoint
app.get('/health', (c) => {
  return c.json({ ok: true }, 200);
});

app.route('/api/v1', authRoute);
app.route('/api/v1', packagesRoute);
app.route('/api/v1', settingsRoute);
app.route('/api/v1', addressRoute);
app.route('/api/v1', ordersRoute);
app.route('/api/v1', paymentsRoute);
// Webhook publik (tanpa prefix /api/v1? PRD tabel menuliskan POST /webhooks/payment).
// Kami pasang di /api/v1/webhooks/payment agar konsisten; gateway memanggil path itu.
app.route('/api/v1', webhookRoute);
app.route('/api/v1', invoiceRoute);
app.route('/api/v1', refundsRoute);
app.route('/api/v1', chefRoute);
app.route('/api/v1', assignmentsRoute);
app.route('/api/v1', courierTripsRoute);

export default app;
export { app };