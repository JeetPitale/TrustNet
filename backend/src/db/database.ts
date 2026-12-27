import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config.js';

let dbInstance: DatabaseSync | null = null;

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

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
      reputation REAL NOT NULL,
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
      score_delta REAL NOT NULL,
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
      previous_score REAL NOT NULL,
      delta REAL NOT NULL,
      new_score REAL NOT NULL,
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
      reputation_delta REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      seq INTEGER PRIMARY KEY AUTOINCREMENT,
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

    CREATE INDEX IF NOT EXISTS idx_subtasks_task ON subtasks(task_id);
    CREATE INDEX IF NOT EXISTS idx_messages_task ON messages(task_id);
    CREATE INDEX IF NOT EXISTS idx_reputation_agent ON reputation_events(agent_id);
    CREATE INDEX IF NOT EXISTS idx_xp_agent ON xp_events(agent_id);
    CREATE INDEX IF NOT EXISTS idx_achievements_agent ON achievements(agent_id);
    CREATE INDEX IF NOT EXISTS idx_security_created ON security_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_seq ON audit_logs(seq ASC);
  `);

  // Safe migrations for existing pre-Agentverse DB files
  ensureColumn(db, 'agents', 'agent_class', `TEXT NOT NULL DEFAULT 'Scout'`);
  ensureColumn(db, 'agents', 'skill_tree_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn(db, 'agents', 'xp', `INTEGER NOT NULL DEFAULT 0`);
  ensureColumn(db, 'agents', 'rank', `TEXT NOT NULL DEFAULT 'Recruit'`);
  ensureColumn(db, 'agents', 'current_district', `TEXT NOT NULL DEFAULT 'guild'`);
  ensureColumn(db, 'agents', 'home_station', `TEXT NOT NULL DEFAULT 'research-lab'`);
  ensureColumn(db, 'agents', 'current_station', `TEXT NOT NULL DEFAULT 'research-lab'`);
  ensureColumn(db, 'agents', 'workflow_state', `TEXT NOT NULL DEFAULT 'idle'`);

  ensureColumn(db, 'tasks', 'difficulty', `TEXT NOT NULL DEFAULT 'Standard'`);
  ensureColumn(db, 'tasks', 'coordinator_id', `TEXT NOT NULL DEFAULT 'agent-paradox'`);
  ensureColumn(db, 'tasks', 'mission_phase', `TEXT NOT NULL DEFAULT 'completed'`);
  ensureColumn(db, 'tasks', 'paradox_summary', `TEXT`);
  ensureColumn(db, 'tasks', 'required_classes_json', `TEXT NOT NULL DEFAULT '["Scout","Analyst","Guardian"]'`);
  ensureColumn(db, 'tasks', 'completion_criteria_json', `TEXT NOT NULL DEFAULT '[]'`);
  ensureColumn(db, 'tasks', 'estimated_effort', `TEXT NOT NULL DEFAULT '3 Stages • Automated Audit'`);
  ensureColumn(db, 'tasks', 'verification_requirements', `TEXT NOT NULL DEFAULT 'Independent Guardian validation + Ed25519 receipts'`);
  ensureColumn(db, 'tasks', 'xp_reward', `INTEGER NOT NULL DEFAULT 60`);

  ensureColumn(db, 'subtasks', 'mission_role', `TEXT NOT NULL DEFAULT 'Specialist'`);
  ensureColumn(db, 'subtasks', 'required_class', `TEXT NOT NULL DEFAULT 'Scout'`);
  ensureColumn(db, 'work_receipts', 'xp_awarded', `INTEGER NOT NULL DEFAULT 0`);
}

export function getDb(customPath?: string): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }
  const targetPath = customPath || config.dbPath;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  initSchema(db);
  dbInstance = db;
  return dbInstance;
}

export function resetDbConnection(customPath?: string): DatabaseSync {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  return getDb(customPath);
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
