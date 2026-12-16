import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { app, OPENAPI_DOC_CONFIG } from '../../api/src/index';

const HEADER =
  '// File ini di-generate otomatis oleh `pnpm --filter @lokala/web generate:api`.\n' +
  '// Jangan edit manual.\n\n';

async function main() {
  const spec = app.getOpenAPIDocument(OPENAPI_DOC_CONFIG);
  const ast = await openapiTS(spec as Parameters<typeof openapiTS>[0]);
  const content = HEADER + astToString(ast);

  const here = dirname(fileURLToPath(import.meta.url));
  const outPath = resolve(here, '../../../packages/api-types/src/schema.d.ts');
  writeFileSync(outPath, content, 'utf8');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
