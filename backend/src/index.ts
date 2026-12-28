import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { config } from './config.js';
import { getDb } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { apiRouter } from './api/routes.js';

let initPromise: Promise<void> | null = null;

export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await getDb();
      await seedDatabaseIfEmpty();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', async (_req: Request, _res: Response, next: NextFunction) => {
    try {
      await ensureInitialized();
      next();
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', apiRouter);

  // Serve built frontend in local/standalone server mode (Vercel serves static CDN assets natively)
  const frontendDist = path.resolve(config.rootDir, 'frontend', 'dist');
  if (!config.isServerless && fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[TrustNet] Unhandled request error:', err);
    if (res.headersSent) return;
    const message = err instanceof Error ? err.message : 'Internal server error';
    res.status(500).json({ error: message });
  });

  return app;
}

async function startServer() {
  await ensureInitialized();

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
