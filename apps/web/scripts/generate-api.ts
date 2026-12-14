import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { app } from '../../api/src/index';

const HEADER =
  '// File ini di-generate otomatis oleh `pnpm --filter @lokala/web generate:api`.\n' +
  '// Jangan edit manual.\n\n';

async function main() {
  const res = await app.request('/openapi.json');
  if (!res.ok) {
    throw new Error(`Gagal mengambil /openapi.json: ${res.status}`);
  }
  const spec = await res.json();
  const ast = await openapiTS(spec);
  const content = HEADER + astToString(ast);

  const here = dirname(fileURLToPath(import.meta.url));
  const outPath = resolve(here, '../../../packages/api-types/src/schema.d.ts');
  writeFileSync(outPath, content, 'utf8');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
