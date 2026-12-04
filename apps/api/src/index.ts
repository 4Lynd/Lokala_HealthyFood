import { Hono } from 'hono';
import authRoute from './modules/auth/auth.route';

const app = new Hono();

// Public health check endpoint
app.get('/health', (c) => {
  return c.json({ ok: true }, 200);
});

app.route('/api/v1', authRoute);

export default app;
export { app };