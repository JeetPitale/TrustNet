import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { eventBus } from '../events/eventBus.js';
import type { AuditEntry } from '../types/domain.js';

const GENESIS_HASH = '0'.repeat(64);

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? 'null' : canonicalJson(item))).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

export function computeAuditHash(
  prevHash: string,
  entry: {
    id: string;
    timestamp: string;
    actorId: string;
    eventType: string;
    targetId: string | null;
    summary: string;
    payloadJson: string;
  },
): string {
  const preimage = [
    prevHash,
    entry.id,
    entry.timestamp,
    entry.actorId,
    entry.eventType,
    entry.targetId ?? '',
    entry.summary,
    entry.payloadJson,
  ].join('|');
  return crypto.createHash('sha256').update(preimage).digest('hex');
}

export function appendAuditLog(params: {
  actorId: string;
  eventType: string;
  targetId?: string | null;
  summary: string;
  payload?: Record<string, unknown>;
  timestamp?: string;
}): AuditEntry {
  const db = getDb();
  const id = `aud-${crypto.randomUUID().slice(0, 12)}`;
  const timestamp = params.timestamp || new Date().toISOString();
  const payloadJson = canonicalJson(params.payload || {});
  const targetId = params.targetId ?? null;

  const latest = db
    .prepare('SELECT entry_hash FROM audit_logs ORDER BY seq DESC LIMIT 1')
    .get() as { entry_hash: string } | undefined;
  const prevHash = latest?.entry_hash || GENESIS_HASH;
  const entryHash = computeAuditHash(prevHash, {
    id,
    timestamp,
    actorId: params.actorId,
    eventType: params.eventType,
    targetId,
    summary: params.summary,
    payloadJson,
  });

  const info = db
    .prepare(
      `INSERT INTO audit_logs (id, timestamp, actor_id, event_type, target_id, summary, payload_json, prev_hash, entry_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, timestamp, params.actorId, params.eventType, targetId, params.summary, payloadJson, prevHash, entryHash);

  const created: AuditEntry = {
    seq: Number(info.lastInsertRowid),
    id,
    timestamp,
    actorId: params.actorId,
    eventType: params.eventType,
    targetId,
    summary: params.summary,
    payloadJson,
    prevHash,
    entryHash,
  };

  eventBus.publish('audit:appended', {
    seq: created.seq,
    id: created.id,
    eventType: created.eventType,
    actorId: created.actorId,
    summary: created.summary,
    entryHash: created.entryHash,
    timestamp: created.timestamp,
  });

  return created;
}

export function listAuditLogs(filters?: {
  actorId?: string;
  eventType?: string;
  targetId?: string;
  limit?: number;
}): AuditEntry[] {
  const db = getDb();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (filters?.actorId) {
    clauses.push('(actor_id = ? OR target_id = ?)');
    args.push(filters.actorId, filters.actorId);
  }
  if (filters?.eventType) {
    clauses.push('event_type = ?');
    args.push(filters.eventType);
  }
  if (filters?.targetId) {
    clauses.push('target_id = ?');
    args.push(filters.targetId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters?.limit ?? 150, 1), 500);
  const rows = db
    .prepare(`SELECT * FROM audit_logs ${where} ORDER BY seq DESC LIMIT ?`)
    .all(...args, limit) as Array<{
    seq: number;
    id: string;
    timestamp: string;
    actor_id: string;
    event_type: string;
    target_id: string | null;
    summary: string;
    payload_json: string;
    prev_hash: string;
    entry_hash: string;
  }>;

  return rows.map((row) => ({
    seq: row.seq,
    id: row.id,
    timestamp: row.timestamp,
    actorId: row.actor_id,
    eventType: row.event_type,
    targetId: row.target_id,
    summary: row.summary,
    payloadJson: row.payload_json,
    prevHash: row.prev_hash,
    entryHash: row.entry_hash,
  }));
}

export function verifyAuditChain(): {
  valid: boolean;
  totalEntries: number;
  headHash: string;
  brokenAtSeq?: number;
  reason?: string;
} {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY seq ASC').all() as Array<{
    seq: number;
    id: string;
    timestamp: string;
    actor_id: string;
    event_type: string;
    target_id: string | null;
    summary: string;
    payload_json: string;
    prev_hash: string;
    entry_hash: string;
  }>;

  let expectedPrev = GENESIS_HASH;
  for (const row of rows) {
    if (row.prev_hash !== expectedPrev) {
      return {
        valid: false,
        totalEntries: rows.length,
        headHash: rows[rows.length - 1]?.entry_hash || GENESIS_HASH,
        brokenAtSeq: row.seq,
        reason: `Previous hash mismatch at sequence #${row.seq}`,
      };
    }
    const recomputed = computeAuditHash(row.prev_hash, {
      id: row.id,
      timestamp: row.timestamp,
      actorId: row.actor_id,
      eventType: row.event_type,
      targetId: row.target_id,
      summary: row.summary,
      payloadJson: row.payload_json,
    });
    if (recomputed !== row.entry_hash) {
      return {
        valid: false,
        totalEntries: rows.length,
        headHash: rows[rows.length - 1]?.entry_hash || GENESIS_HASH,
        brokenAtSeq: row.seq,
        reason: `Entry hash tampered at sequence #${row.seq}`,
      };
    }
    expectedPrev = row.entry_hash;
  }

  return {
    valid: true,
    totalEntries: rows.length,
    headHash: expectedPrev,
  };
}
