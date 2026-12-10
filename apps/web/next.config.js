import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

// Load monorepo root .env so Next.js BFF routes and public env vars share the root config.
const rootEnvPath = resolve(process.cwd(), '../../.env');
if (existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@lokala/shared'],
  async rewrites() {
    const apiBase = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3001';
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiBase}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
