import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

const envPath = path.join(ROOT_DIR, '.env');
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(envPath);
}

export type LlmMode = 'deterministic' | 'gemini' | 'openai';

function resolveLlmMode(): LlmMode {
  const raw = (process.env.TRUSTNET_LLM_MODE || 'deterministic').toLowerCase();
  if (raw === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (raw === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  return 'deterministic';
}

function resolvePort(): number {
  const parsed = Number(process.env.PORT || 3001);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 3001;
}

const isProduction = process.env.NODE_ENV === 'production' || process.env.VERCEL === '1';

export const config = {
  rootDir: ROOT_DIR,
  host: process.env.HOST?.trim() || undefined,
  port: resolvePort(),
  dbPath: process.env.DB_PATH
    ? path.resolve(ROOT_DIR, process.env.DB_PATH)
    : path.join(ROOT_DIR, 'data', 'trustnet.db'),
  databaseUrl: process.env.DATABASE_URL?.trim() || process.env.POSTGRES_URL?.trim() || '',
  sessionSecret:
    process.env.TRUSTNET_SESSION_SECRET ||
    crypto.createHash('sha256').update(`trustnet-local-${ROOT_DIR}`).digest('hex'),
  supervisorPasskey: process.env.TRUSTNET_SUPERVISOR_PASSKEY || 'trustnet-admin-2026',
  demoTestPasskey:
    process.env.TRUSTNET_DEMO_PASSKEY?.trim() || (isProduction ? '' : 'trustnet-demo-test-2026'),
  llmMode: resolveLlmMode(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  isServerless: process.env.VERCEL === '1',
  isProduction,
};
