import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../..');

export type LlmMode = 'deterministic' | 'gemini' | 'openai';

function resolveLlmMode(): LlmMode {
  const raw = (process.env.TRUSTNET_LLM_MODE || 'deterministic').toLowerCase();
  if (raw === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (raw === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  return 'deterministic';
}

export const config = {
  rootDir: ROOT_DIR,
  port: Number(process.env.PORT || 3001),
  dbPath: process.env.DB_PATH
    ? path.resolve(ROOT_DIR, process.env.DB_PATH)
    : path.join(ROOT_DIR, 'data', 'trustnet.db'),
  sessionSecret:
    process.env.TRUSTNET_SESSION_SECRET ||
    crypto.createHash('sha256').update(`trustnet-local-${ROOT_DIR}`).digest('hex'),
  supervisorPasskey: process.env.TRUSTNET_SUPERVISOR_PASSKEY || 'trustnet-admin-2026',
  llmMode: resolveLlmMode(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  isProduction: process.env.NODE_ENV === 'production',
};
