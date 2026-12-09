import { serve } from '@hono/node-server';
import { app } from './index';

const DEFAULT_API_PORT = 3001;
const HOSTNAME = '127.0.0.1';

function resolvePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_API_PORT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return DEFAULT_API_PORT;
  }
  return parsed;
}

const port = resolvePort(process.env.API_PORT);

serve(
  {
    fetch: app.fetch,
    port,
    hostname: HOSTNAME,
  },
  (info) => {
    console.log(`Lokala API listening on http://${HOSTNAME}:${info.port}`);
  },
);
