import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { Pool, neonConfig } from '@neondatabase/serverless';
import { config } from '../config.js';

export interface DbClient {
  dialect: 'sqlite' | 'postgres';
  get<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T | undefined>;
  all<T = Record<string, unknown>>(sql: string, ...params: unknown[]): Promise<T[]>;
  run(sql: string, ...params: unknown[]): Promise<{ lastInsertRowid?: number | string; changes?: number }>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

let dbInstance: DbClient | null = null;
let schemaReadyPromise: Promise<void> | null = null;
let activeTargetKey = '';

function toPostgresPlaceholders(sql: string): string {
  let idx = 0;
  let inSingle = false;
  let out = '';
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingle = !inSingle;
      out += ch;
    } else if (ch === '?' && !inSingle) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

async function createSqliteClient(targetPath: string): Promise<DbClient> {
  const { DatabaseSync } = await import('node:sqlite');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const raw: DatabaseSync = new DatabaseSync(targetPath);
  const toParams = (p: unknown[]) => p as SQLInputValue[];
  return {
    dialect: 'sqlite',
    async get<T>(sql: string, ...params: unknown[]) {
      return raw.prepare(sql).get(...toParams(params)) as unknown as T | undefined;
    },
    async all<T>(sql: string, ...params: unknown[]) {
      return raw.prepare(sql).all(...toParams(params)) as unknown as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const info = raw.prepare(sql).run(...toParams(params));
      return {
        lastInsertRowid: typeof info.lastInsertRowid === 'bigint' ? Number(info.lastInsertRowid) : info.lastInsertRowid,
        changes: typeof info.changes === 'bigint' ? Number(info.changes) : info.changes,
      };
    },
    async exec(sql: string) {
      raw.exec(sql);
    },
    async close() {
      raw.close();
    },
  };
}

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let inSingle = false;
  let current = '';
  for (let i = 0; i < sql.length; i += 1) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingle = !inSingle;
      current += ch;
    } else if (ch === ';' && !inSingle) {
      const trimmed = current.trim();
      if (trimmed) statements.push(trimmed);
      current = '';
    } else {
      current += ch;
    }
  }
  const trailing = current.trim();
  if (trailing) statements.push(trailing);
  return statements;
}

function createPostgresClient(databaseUrl: string): DbClient {
  neonConfig.poolQueryViaFetch = true;
  const pool = new Pool({ connectionString: databaseUrl });
  return {
    dialect: 'postgres',
    async get<T>(sql: string, ...params: unknown[]) {
      const res = await pool.query(toPostgresPlaceholders(sql), params);
      return (res.rows[0] as T | undefined) ?? undefined;
    },
    async all<T>(sql: string, ...params: unknown[]) {
      const res = await pool.query(toPostgresPlaceholders(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, ...params: unknown[]) {
      const res = await pool.query(toPostgresPlaceholders(sql), params);
      const firstRow = res.rows[0] as Record<string, unknown> | undefined;
      const lastId = firstRow && 'seq' in firstRow ? Number(firstRow.seq) : undefined;
      return { lastInsertRowid: lastId, changes: res.rowCount ?? 0 };
    },
    async exec(sql: string) {
      for (const stmt of splitSqlStatements(sql)) {
        await pool.query(stmt);
      }
    },
    async close() {
      await pool.end();
    },
  };
}

async function ensureColumnSqlite(db: DbClient, table: string, column: string, definition: string): Promise<void> {
  const cols = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
  if (!cols.some((c) => c.name === column)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export async function initSchema(db: DbClient): Promise<void> {
  const realType = db.dialect === 'postgres' ? 'DOUBLE PRECISION' : 'REAL';
  const seqCol = db.dialect === 'postgres' ? 'SERIAL PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';

  if (db.dialect === 'sqlite') {
    await db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
    `);
  }

  await db.exec(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      did TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      handle TEXT NOT NULL UNIQUE,
      avatar_seed TEXT NOT NULL,
      accent_hex TEXT NOT NULL,
      owner TEXT NOT NULL,
      agent_class TEXT NOT NULL DEFAULT 'Scout',
      role_category TEXT NOT NULL,
      specialization TEXT NOT NULL,
      bio TEXT NOT NULL,
      capabilities_json TEXT NOT NULL,
      permissions_json TEXT NOT NULL,
      skill_tree_json TEXT NOT NULL DEFAULT '[]',
      availability TEXT NOT NULL,
      reputation ${realType} NOT NULL,
      xp INTEGER NOT NULL DEFAULT 0,
      rank TEXT NOT NULL DEFAULT 'Recruit',
      tasks_completed INTEGER NOT NULL DEFAULT 0,
      tasks_failed INTEGER NOT NULL DEFAULT 0,
      public_key_pem TEXT NOT NULL,
      private_key_pem TEXT NOT NULL,
      key_fingerprint TEXT NOT NULL,
      api_token TEXT NOT NULL UNIQUE,
      current_task_id TEXT,
      current_district TEXT NOT NULL DEFAULT 'guild',
      home_station TEXT NOT NULL DEFAULT 'research-lab',
      current_station TEXT NOT NULL DEFAULT 'research-lab',
      workflow_state TEXT NOT NULL DEFAULT 'idle',
      is_quarantined INTEGER NOT NULL DEFAULT 0,
      quarantine_reason TEXT,
      is_synthetic_adversary INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      submitted_by TEXT NOT NULL,
      status TEXT NOT NULL,
      coordinator_id TEXT NOT NULL DEFAULT 'agent-paradox',
      mission_phase TEXT NOT NULL DEFAULT 'completed',
      paradox_summary TEXT,
      difficulty TEXT NOT NULL DEFAULT 'Standard',
      required_classes_json TEXT NOT NULL DEFAULT '["Scout","Analyst","Guardian"]',
      completion_criteria_json TEXT NOT NULL DEFAULT '[]',
      estimated_effort TEXT NOT NULL DEFAULT '3 Stages • Automated Audit',
      verification_requirements TEXT NOT NULL DEFAULT 'Independent Guardian validation + Ed25519 receipts',
      xp_reward INTEGER NOT NULL DEFAULT 60,
      constraints_json TEXT NOT NULL,
      selected_agent_ids_json TEXT NOT NULL,
      progress_pct INTEGER NOT NULL DEFAULT 0,
      execution_mode TEXT NOT NULL,
      final_result_json TEXT,
      error_summary TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS subtasks (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      stage TEXT NOT NULL,
      title TEXT NOT NULL,
      mission_role TEXT NOT NULL DEFAULT 'Specialist',
      required_class TEXT NOT NULL DEFAULT 'Scout',
      assigned_agent_id TEXT,
      previous_agent_id TEXT,
      depends_on_json TEXT NOT NULL,
      required_capability TEXT NOT NULL,
      required_permission TEXT NOT NULL,
      status TEXT NOT NULL,
      access_revoked INTEGER NOT NULL DEFAULT 0,
      input_payload_json TEXT,
      output_payload_json TEXT,
      decision_summary TEXT,
      validation_status TEXT NOT NULL DEFAULT 'pending',
      validation_notes TEXT,
      started_at TEXT,
      completed_at TEXT,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      subtask_id TEXT,
      sender_id TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      recipient_id TEXT,
      kind TEXT NOT NULL,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      signature TEXT NOT NULL,
      signature_valid INTEGER NOT NULL DEFAULT 1,
      execution_mode TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS work_receipts (
      id TEXT PRIMARY KEY,
      receipt_key TEXT NOT NULL UNIQUE,
      agent_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      subtask_id TEXT NOT NULL,
      issuer_id TEXT NOT NULL,
      output_hash TEXT NOT NULL,
      validation_result TEXT NOT NULL,
      score_delta ${realType} NOT NULL,
      xp_awarded INTEGER NOT NULL DEFAULT 0,
      summary TEXT NOT NULL,
      issuer_signature TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reputation_events (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      task_id TEXT,
      receipt_id TEXT,
      security_event_id TEXT,
      previous_score ${realType} NOT NULL,
      delta ${realType} NOT NULL,
      new_score ${realType} NOT NULL,
      reason TEXT NOT NULL,
      evidence_summary TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS xp_events (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      task_id TEXT,
      receipt_id TEXT NOT NULL,
      previous_xp INTEGER NOT NULL,
      delta_xp INTEGER NOT NULL,
      new_xp INTEGER NOT NULL,
      previous_rank TEXT NOT NULL,
      new_rank TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      agent_id TEXT NOT NULL,
      badge_key TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      evidence_type TEXT NOT NULL,
      evidence_id TEXT NOT NULL,
      evidence_summary TEXT NOT NULL,
      task_id TEXT,
      unlocked_at TEXT NOT NULL,
      UNIQUE(agent_id, badge_key)
    );

    CREATE TABLE IF NOT EXISTS security_events (
      id TEXT PRIMARY KEY,
      event_type TEXT NOT NULL,
      severity TEXT NOT NULL,
      agent_id TEXT,
      target_agent_id TEXT,
      task_id TEXT,
      subtask_id TEXT,
      control_triggered TEXT NOT NULL,
      outcome TEXT NOT NULL,
      description TEXT NOT NULL,
      evidence_json TEXT NOT NULL,
      reputation_delta ${realType} NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      seq ${seqCol},
      id TEXT NOT NULL UNIQUE,
      timestamp TEXT NOT NULL,
      actor_id TEXT NOT NULL,
      event_type TEXT NOT NULL,
      target_id TEXT,
      summary TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      prev_hash TEXT NOT NULL,
      entry_hash TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS approval_requests (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      subtask_id TEXT NOT NULL,
      requested_by_agent_id TEXT NOT NULL,
      action_type TEXT NOT NULL,
      summary TEXT NOT NULL,
      details_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      decided_by TEXT,
      decision_note TEXT,
      created_at TEXT NOT NULL,
      decided_at TEXT
    );

    CREATE TABLE IF NOT EXISTS collaboration_edges (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      task_id TEXT NOT NULL,
      task_title TEXT NOT NULL,
      weight INTEGER NOT NULL DEFAULT 1,
      active INTEGER NOT NULL DEFAULT 1,
      blocked INTEGER NOT NULL DEFAULT 0,
      last_activity_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS human_sessions (
      token_hash TEXT PRIMARY KEY,
      supervisor_name TEXT NOT NULL,
      role TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS system_locks (
      lock_key TEXT PRIMARY KEY,
      owner TEXT NOT NULL,
      acquired_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks(task_id);
    CREATE INDEX IF NOT EXISTS idx_messages_task ON messages(task_id);
    CREATE INDEX IF NOT EXISTS idx_reputation_agent ON reputation_events(agent_id);
    CREATE INDEX IF NOT EXISTS idx_xp_agent ON xp_events(agent_id);
    CREATE INDEX IF NOT EXISTS idx_achievements_agent ON achievements(agent_id);
    CREATE INDEX IF NOT EXISTS idx_security_created ON security_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_seq ON audit_logs(seq ASC);
  `);

  if (db.dialect === 'sqlite') {
    await ensureColumnSqlite(db, 'agents', 'agent_class', `TEXT NOT NULL DEFAULT 'Scout'`);
    await ensureColumnSqlite(db, 'agents', 'skill_tree_json', `TEXT NOT NULL DEFAULT '[]'`);
    await ensureColumnSqlite(db, 'agents', 'xp', `INTEGER NOT NULL DEFAULT 0`);
    await ensureColumnSqlite(db, 'agents', 'rank', `TEXT NOT NULL DEFAULT 'Recruit'`);
    await ensureColumnSqlite(db, 'agents', 'current_district', `TEXT NOT NULL DEFAULT 'guild'`);
    await ensureColumnSqlite(db, 'agents', 'home_station', `TEXT NOT NULL DEFAULT 'research-lab'`);
    await ensureColumnSqlite(db, 'agents', 'current_station', `TEXT NOT NULL DEFAULT 'research-lab'`);
    await ensureColumnSqlite(db, 'agents', 'workflow_state', `TEXT NOT NULL DEFAULT 'idle'`);

    await ensureColumnSqlite(db, 'tasks', 'difficulty', `TEXT NOT NULL DEFAULT 'Standard'`);
    await ensureColumnSqlite(db, 'tasks', 'coordinator_id', `TEXT NOT NULL DEFAULT 'agent-paradox'`);
    await ensureColumnSqlite(db, 'tasks', 'mission_phase', `TEXT NOT NULL DEFAULT 'completed'`);
    await ensureColumnSqlite(db, 'tasks', 'paradox_summary', `TEXT`);
    await ensureColumnSqlite(
      db,
      'tasks',
      'required_classes_json',
      `TEXT NOT NULL DEFAULT '["Scout","Analyst","Guardian"]'`,
    );
    await ensureColumnSqlite(db, 'tasks', 'completion_criteria_json', `TEXT NOT NULL DEFAULT '[]'`);
    await ensureColumnSqlite(
      db,
      'tasks',
      'estimated_effort',
      `TEXT NOT NULL DEFAULT '3 Stages • Automated Audit'`,
    );
    await ensureColumnSqlite(
      db,
      'tasks',
      'verification_requirements',
      `TEXT NOT NULL DEFAULT 'Independent Guardian validation + Ed25519 receipts'`,
    );
    await ensureColumnSqlite(db, 'tasks', 'xp_reward', `INTEGER NOT NULL DEFAULT 60`);

    await ensureColumnSqlite(db, 'subtasks', 'mission_role', `TEXT NOT NULL DEFAULT 'Specialist'`);
    await ensureColumnSqlite(db, 'subtasks', 'required_class', `TEXT NOT NULL DEFAULT 'Scout'`);
    await ensureColumnSqlite(db, 'work_receipts', 'xp_awarded', `INTEGER NOT NULL DEFAULT 0`);
  }
}

export async function getDb(customPath?: string): Promise<DbClient> {
  if (!customPath && dbInstance) {
    if (schemaReadyPromise) await schemaReadyPromise;
    return dbInstance;
  }

  const targetKey = customPath
    ? `sqlite:${customPath}`
    : config.databaseUrl
      ? `postgres:${config.databaseUrl}`
      : `sqlite:${config.dbPath}`;

  if (dbInstance && activeTargetKey === targetKey) {
    if (schemaReadyPromise) await schemaReadyPromise;
    return dbInstance;
  }

  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
    schemaReadyPromise = null;
  }

  activeTargetKey = targetKey;
  const client =
    !customPath && config.databaseUrl
      ? createPostgresClient(config.databaseUrl)
      : await createSqliteClient(customPath || config.dbPath);

  dbInstance = client;
  schemaReadyPromise = initSchema(client).catch((err) => {
    dbInstance = null;
    schemaReadyPromise = null;
    throw err;
  });
  await schemaReadyPromise;
  return client;
}

export async function resetDbConnection(customPath?: string): Promise<DbClient> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
    schemaReadyPromise = null;
    activeTargetKey = '';
  }
  return getDb(customPath);
}

export async function closeDb(): Promise<void> {
  if (dbInstance) {
    await dbInstance.close();
    dbInstance = null;
    schemaReadyPromise = null;
    activeTargetKey = '';
  }
}
