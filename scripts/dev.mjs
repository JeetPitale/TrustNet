import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const envFile = path.join(rootDir, '.env');
if (fs.existsSync(envFile) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envFile);
}

const backendPort = Number(process.env.BACKEND_PORT || process.env.PORT || 3001);
const frontendPort = Number(process.env.VITE_PORT || 5173);
const apiTarget = process.env.VITE_API_TARGET || `http://127.0.0.1:${backendPort}`;

const children = [];
let shuttingDown = false;

function isPortListening(port, host) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (busy) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(350);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

async function checkPortBusy(port) {
  const [v4, v6] = await Promise.all([
    isPortListening(port, '127.0.0.1'),
    isPortListening(port, '::1'),
  ]);
  return v4 || v6;
}

function start(name, cmd, args, extraEnv) {
  const proc = spawn(cmd, args, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, ...extraEnv },
  });
  proc.on('exit', (code) => {
    if (!shuttingDown && code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}; stopping dev processes.`);
      shutdown(code);
    }
  });
  children.push(proc);
  return proc;
}

async function waitForBackendHealth(proc, timeoutMs = 20000) {
  const startTime = Date.now();
  while (Date.now() - startTime < timeoutMs) {
    if (proc.exitCode !== null) {
      throw new Error(`Backend exited during startup with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(`${apiTarget}/api/health`);
      if (res.ok) {
        const json = await res.json();
        if (json?.ok && json?.service === 'trustnet-agentverse-backend') {
          return;
        }
      }
    } catch {
      // Backend still initializing
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Timed out waiting for TrustNet backend at ${apiTarget}/api/health`);
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null) {
      child.kill('SIGTERM');
    }
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function main() {
  if (await checkPortBusy(backendPort)) {
    console.error(
      `[dev] Port ${backendPort} is already in use. Stop the existing process or run with a free port (e.g. PORT=${backendPort + 1} npm run dev).`,
    );
    process.exit(1);
  }
  if (await checkPortBusy(frontendPort)) {
    console.error(
      `[dev] Port ${frontendPort} is already in use. Stop the existing process or run with VITE_PORT=${frontendPort + 1} npm run dev.`,
    );
    process.exit(1);
  }

  const sharedEnv = {
    PORT: String(backendPort),
    BACKEND_PORT: String(backendPort),
    VITE_PORT: String(frontendPort),
    VITE_API_TARGET: apiTarget,
  };

  const backend = start('backend', 'npm', ['--workspace=@trustnet/backend', 'run', 'dev'], sharedEnv);
  await waitForBackendHealth(backend);
  start('frontend', 'npm', ['--workspace=@trustnet/frontend', 'run', 'dev'], sharedEnv);
}

main().catch((err) => {
  console.error(`[dev] ${err.message}`);
  shutdown(1);
});
