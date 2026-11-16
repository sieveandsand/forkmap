import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const core = fileURLToPath(new URL('../core/src/index.ts', import.meta.url));
// In development, point FORKMAP_API at a running `forkmap open` server to use its graph.
const api = process.env.FORKMAP_API;

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@forkmap/core': core } },
  worker: { format: 'es' },
  build: { outDir: 'dist', sourcemap: true, chunkSizeWarningLimit: 2500 },
  server: api ? { proxy: { '/api': api } } : {},
});
