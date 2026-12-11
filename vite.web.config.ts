// Browser build of the front end for the GitHub Pages demo (npm run build:web).
// Same renderer as the desktop app; src/renderer/webBridge.ts stands in for the
// Electron bridge, so wiring/checks/diagrams work and compiling explains itself.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

const pkg = JSON.parse(readFileSync(resolve(__dirname, 'package.json'), 'utf8')) as { version: string };

export default defineConfig({
  root: 'src/renderer',
  // served at https://<user>.github.io/mpmc-arduino-lab/
  base: process.env.WEB_BASE ?? '/mpmc-arduino-lab/',
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: { outDir: resolve(__dirname, 'dist-web'), emptyOutDir: true, target: 'es2022' },
  worker: { format: 'es' },
});
