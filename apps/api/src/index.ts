import { createRoute, z } from '@hono/zod-openapi';
import { createOpenAPIApp } from './lib/openapi';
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
import adminRoute from './modules/admin/admin.route';
import singleMenusRoute from './modules/single-menus/single-menus.route';

const app = createOpenAPIApp();

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (process.env.NODE_ENV === 'production') {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
});

app.openAPIRegistry.registerComponent('securitySchemes', 'bearerAuth', {
  type: 'http',
  scheme: 'bearer',
  bearerFormat: 'JWT',
});

const healthRoute = createRoute({
  method: 'get',
  path: '/health',
  tags: ['Health'],
  summary: 'Health check',
  responses: {
    200: {
      description: 'API sehat',
      content: {
        'application/json': {
          schema: z.object({ ok: z.boolean() }),
        },
      },
    },
  },
});

// Public health check endpoint
app.openapi(healthRoute, (c) => {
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
app.route('/api/v1', adminRoute);
app.route('/api/v1', singleMenusRoute);

export const OPENAPI_DOC_CONFIG = {
  openapi: '3.0.0',
  info: {
    title: 'Lokala API',
    version: '1.0.0',
  },
};

// Daftarkan /openapi.json hanya di lingkungan non-produksi.
if (process.env.NODE_ENV !== 'production') {
  app.doc('/openapi.json', OPENAPI_DOC_CONFIG);
}

export default app;
export { app };