import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server of the web UI. Requests to /api go to the API server
// (API_PROXY_TARGET, default: the local server from `npm run dev`).
// WEB_CACHE_DIR gives an instance its own cache directory: Vite keeps its process
// lock in <cacheDir>/lock, so the browser tests (playwright.config.ts) run next to
// `npm run dev` without sharing lock or pre-bundled dependencies (docs/testing.md).
export default defineConfig({
  root: import.meta.dirname,
  ...(process.env.WEB_CACHE_DIR ? { cacheDir: process.env.WEB_CACHE_DIR } : {}),
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: Number(process.env.WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {
      '/api': process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:3000',
    },
  },
});
