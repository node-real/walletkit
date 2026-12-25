// Bundles the iOS policy tests with Vite (resolves the `@/` alias and JSON
// imports) and runs them with the built-in Node.js test runner. Offline only.
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { build } from 'vite';

const packageDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(packageDir, 'node_modules/.cache/walletkit-ios-test');

await build({
  configFile: false,
  root: packageDir,
  logLevel: 'warn',
  resolve: {
    alias: { '@': path.join(packageDir, 'src') },
  },
  build: {
    ssr: path.join(packageDir, 'test/ios/ios.test.ts'),
    outDir,
    emptyOutDir: true,
    target: 'node18',
    minify: false,
    rollupOptions: {
      output: { format: 'es', entryFileNames: 'ios.test.mjs' },
    },
  },
});

process.env.WALLETKIT_IOS_TEST_PACKAGE_DIR = packageDir;
await import(pathToFileURL(path.join(outDir, 'ios.test.mjs')).href);
