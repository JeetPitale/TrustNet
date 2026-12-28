import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { getDb } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { apiRouter } from './api/routes.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', apiRouter);

  // Serve built frontend in production or when dist exists
  const frontendDist = path.resolve(config.rootDir, 'frontend', 'dist');
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  return app;
}

async function startServer() {
  getDb();
  await seedDatabaseIfEmpty();

  const app = createApp();
  const onListen = () => {
    const hostLabel = config.host || 'localhost';
    console.log(`[TrustNet] Backend running on http://${hostLabel}:${config.port}`);
    console.log(`[TrustNet] Execution mode: ${config.llmMode}`);
  };
  const server = config.host
    ? app.listen(config.port, config.host, onListen)
    : app.listen(config.port, onListen);

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `[TrustNet] Port ${config.port} is already in use. Stop the conflicting process or start with another port (e.g. PORT=${config.port + 1}).`,
      );
    } else {
      console.error('[TrustNet] Server listen error:', err);
    }
    process.exit(1);
  });
}

// Start HTTP server unless imported by test runner
const isDirectEntry =
  process.argv[1] &&
  (process.argv[1].endsWith('index.ts') || process.argv[1].endsWith('index.js'));

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('[TrustNet] Fatal startup error:', err);
    process.exit(1);
  });
}
