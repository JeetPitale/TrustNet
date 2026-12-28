import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootEnvPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(rootEnvPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnvPath);
}

const backendPort = process.env.BACKEND_PORT || process.env.PORT || '3001';
const apiTarget = process.env.VITE_API_TARGET || `http://127.0.0.1:${backendPort}`;
const frontendPort = Number(process.env.VITE_PORT || 5173);
const viteHost = process.env.VITE_HOST || true;

const apiProxy: Record<string, string | ProxyOptions> = {
  '/api': {
    target: apiTarget,
    changeOrigin: true,
    ws: true,
    configure(proxy) {
      proxy.on('error', (err, _req, res) => {
        if (res && 'writeHead' in res && !res.headersSent) {
          res.writeHead(503, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              error: 'Backend unavailable',
              message: `Unable to reach TrustNet API at ${apiTarget} (${err.message})`,
            }),
          );
        }
      });
    },
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: viteHost,
    port: frontendPort,
    strictPort: true,
    proxy: apiProxy,
  },
  preview: {
    host: viteHost,
    port: frontendPort,
    proxy: apiProxy,
  },
});
