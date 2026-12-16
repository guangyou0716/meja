// Bundles the API (and the shared @meja/domain source) into dist/main.js for `npm start`.
// npm packages stay external and are loaded from node_modules at run time.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/main.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  sourcemap: true,
  packages: 'external',
  // The domain is TypeScript source in this repo, so it is bundled rather than imported.
  alias: { '@meja/domain': '../../packages/domain/src/index.ts' },
  tsconfig: 'tsconfig.json',
  logLevel: 'info'
});
