import { Hono } from 'hono';

const app = new Hono();

// Public health check endpoint
app.get('/health', (c) => {
  return c.json({ ok: true }, 200);
});

export default app;
export { app };