import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Dev server of the web UI. Requests to /api go to the API server
// (API_PROXY_TARGET, default: the local server from `npm run dev`).
export default defineConfig({
  root: import.meta.dirname,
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
