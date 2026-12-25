// Runs the offline iOS security policy tests through Vite's module loader, so
// the tests resolve the `@/` alias, TypeScript and JSON like the library build.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  appType: 'custom',
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { disabled: true },
  resolve: { alias: { '@': path.join(root, 'src') } },
});

try {
  await server.ssrLoadModule('/test/ios/ios.test.ts');
} finally {
  await server.close();
}
