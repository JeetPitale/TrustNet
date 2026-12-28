import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { appendAuditLog } from '../audit/auditService.js';
import { eventBus } from '../events/eventBus.js';
import type { SecurityEvent, SecurityEventType, SecuritySeverity } from '../types/domain.js';

interface SecurityRow {
  id: string;
  event_type: string;
  severity: string;
  agent_id: string | null;
  target_agent_id: string | null;
  task_id: string | null;
  subtask_id: string | null;
  control_triggered: string;
  outcome: string;
  description: string;
  evidence_json: string;
  reputation_delta: number;
  created_at: string;
}

function rowToSecurityEvent(row: SecurityRow): SecurityEvent {
  return {
    id: row.id,
    eventType: row.event_type as SecurityEventType,
    severity: row.severity as SecuritySeverity,
    agentId: row.agent_id,
    targetAgentId: row.target_agent_id,
    taskId: row.task_id,
    subtaskId: row.subtask_id,
    controlTriggered: row.control_triggered,
    outcome: row.outcome as SecurityEvent['outcome'],
    description: row.description,
    evidence: JSON.parse(row.evidence_json) as Record<string, unknown>,
    reputationDelta: Number(row.reputation_delta),
    createdAt: row.created_at,
  };
}

export async function recordSecurityEvent(input: {
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  agentId?: string | null;
  targetAgentId?: string | null;
  taskId?: string | null;
  subtaskId?: string | null;
  controlTriggered: string;
  outcome: SecurityEvent['outcome'];
  description: string;
  evidence?: Record<string, unknown>;
  reputationDelta?: number;
  actorId?: string;
}): Promise<SecurityEvent> {
  const db = await getDb();
  const id = `sec-${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();
  const evidence = input.evidence || {};
  const delta = input.reputationDelta ?? 0;

  await db.run(
    `INSERT INTO security_events (
      id, event_type, severity, agent_id, target_agent_id, task_id, subtask_id,
      control_triggered, outcome, description, evidence_json, reputation_delta, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    input.eventType,
    input.severity,
    input.agentId ?? null,
    input.targetAgentId ?? null,
    input.taskId ?? null,
    input.subtaskId ?? null,
    input.controlTriggered,
    input.outcome,
    input.description,
    JSON.stringify(evidence),
    delta,
    createdAt,
  );

  await appendAuditLog({
    actorId: input.actorId || input.agentId || 'system:immune',
    eventType: input.eventType,
    targetId: input.targetAgentId || input.taskId || input.agentId || null,
    summary: input.description,
    payload: {
      securityEventId: id,
      controlTriggered: input.controlTriggered,
      outcome: input.outcome,
      reputationDelta: delta,
      evidence,
    },
    timestamp: createdAt,
  });

  const event: SecurityEvent = {
    id,
    eventType: input.eventType,
    severity: input.severity,
    agentId: input.agentId ?? null,
    targetAgentId: input.targetAgentId ?? null,
    taskId: input.taskId ?? null,
    subtaskId: input.subtaskId ?? null,
    controlTriggered: input.controlTriggered,
    outcome: input.outcome,
    description: input.description,
    evidence,
    reputationDelta: delta,
    createdAt,
  };

  eventBus.publish('security:event', { securityEvent: event });
  return event;
}

export async function listSecurityEvents(filters?: {
  agentId?: string;
  taskId?: string;
  eventType?: string;
  limit?: number;
}): Promise<SecurityEvent[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (filters?.agentId) {
    clauses.push('(agent_id = ? OR target_agent_id = ?)');
    args.push(filters.agentId, filters.agentId);
  }
  if (filters?.taskId) {
    clauses.push('task_id = ?');
    args.push(filters.taskId);
  }
  if (filters?.eventType) {
    clauses.push('event_type = ?');
    args.push(filters.eventType);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 300);
  const rows = await db.all<SecurityRow>(
    `SELECT * FROM security_events ${where} ORDER BY created_at DESC LIMIT ?`,
    ...args,
    limit,
  );
  return rows.map(rowToSecurityEvent);
}

export async function blockAgentCollaborationEdges(agentId: string): Promise<void> {
  const db = await getDb();
  await db.run(
    `UPDATE collaboration_edges SET blocked = 1, active = 0 WHERE source_id = ? OR target_id = ?`,
    agentId,
    agentId,
  );
}

export async function unblockAgentCollaborationEdges(agentId: string): Promise<void> {
  const db = await getDb();
  await db.run(
    `UPDATE collaboration_edges SET blocked = 0 WHERE source_id = ? OR target_id = ?`,
    agentId,
    agentId,
  );
}
