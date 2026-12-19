import { serve } from '@hono/node-server';
import { app } from './index';
import { expireOverduePayments, expireUnpaidOrders } from './lib/payment-service';

const DEFAULT_API_PORT = 3001;
const HOSTNAME = process.env.HOST ?? '0.0.0.0';
const ORDER_EXPIRY_INTERVAL_MS = 60 * 1000; // Jalankan tiap 1 menit

function resolvePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_API_PORT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 65535) {
    return DEFAULT_API_PORT;
  }
  return parsed;
}

const port = resolvePort(process.env.API_PORT ?? process.env.PORT);

async function runOrderExpirySweep() {
  try {
    await expireOverduePayments();
    await expireUnpaidOrders();
  } catch (err) {
    console.error('Gagal menjalankan job kedaluwarsa pesanan:', err);
  }
}

serve(
  {
    fetch: app.fetch,
    port,
    hostname: HOSTNAME,
  },
  (info) => {
    console.log(`Lokala API listening on http://${HOSTNAME}:${info.port}`);
    void runOrderExpirySweep();
    const timer = setInterval(() => {
      void runOrderExpirySweep();
    }, ORDER_EXPIRY_INTERVAL_MS);
    timer.unref();
  },
);
