import { rolldown } from 'rolldown';
import { mkdir } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
const bundle = await rolldown({ input: 'server/worker.ts', platform: 'browser' });
try {
  await bundle.write({ file: 'dist/worker.mjs', format: 'es', inlineDynamicImports: true });
} finally {
  await bundle.close();
}
