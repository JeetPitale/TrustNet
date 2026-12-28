import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { appendAuditLog, canonicalJson } from '../audit/auditService.js';
import {
  getAgentById,
  signAgentPayload,
  verifyAgentSignature,
} from '../identity/identityService.js';
import {
  awardVerifiedXp,
  evaluateAndUnlockAchievements,
  listAgentAchievements,
  listXpEvents,
} from '../reputation/progressionService.js';
import { recordSecurityEvent } from '../security/securityService.js';
import { eventBus } from '../events/eventBus.js';
import type {
  ReputationEvent,
  SubtaskStage,
  SubtaskStatus,
  TrustPassport,
  WorkReceipt,
} from '../types/domain.js';

interface ReceiptRow {
  id: string;
  receipt_key: string;
  agent_id: string;
  task_id: string;
  subtask_id: string;
  issuer_id: string;
  output_hash: string;
  validation_result: string;
  score_delta: number;
  xp_awarded: number;
  summary: string;
  issuer_signature: string;
  verified: number;
  created_at: string;
}

interface ReputationRow {
  id: string;
  agent_id: string;
  task_id: string | null;
  receipt_id: string | null;
  security_event_id: string | null;
  previous_score: number;
  delta: number;
  new_score: number;
  reason: string;
  evidence_summary: string;
  created_at: string;
}

function rowToReceipt(row: ReceiptRow): WorkReceipt {
  return {
    id: row.id,
    receiptKey: row.receipt_key,
    agentId: row.agent_id,
    taskId: row.task_id,
    subtaskId: row.subtask_id,
    issuerId: row.issuer_id,
    outputHash: row.output_hash,
    validationResult: row.validation_result as 'passed' | 'failed',
    scoreDelta: Number(row.score_delta),
    xpAwarded: Number(row.xp_awarded || 0),
    summary: row.summary,
    issuerSignature: row.issuer_signature,
    verified: Boolean(row.verified),
    createdAt: row.created_at,
  };
}

function rowToReputationEvent(row: ReputationRow): ReputationEvent {
  return {
    id: row.id,
    agentId: row.agent_id,
    taskId: row.task_id,
    receiptId: row.receipt_id,
    securityEventId: row.security_event_id,
    previousScore: Number(row.previous_score),
    delta: Number(row.delta),
    newScore: Number(row.new_score),
    reason: row.reason,
    evidenceSummary: row.evidence_summary,
    createdAt: row.created_at,
  };
}

export function hashOutput(output: unknown): string {
  return crypto.createHash('sha256').update(canonicalJson(output)).digest('hex');
}

export async function adjustAgentReputation(params: {
  agentId: string;
  delta: number;
  reason: string;
  evidenceSummary: string;
  taskId?: string | null;
  receiptId?: string | null;
  securityEventId?: string | null;
  actorId?: string;
}): Promise<ReputationEvent> {
  const db = await getDb();
  const agent = await getAgentById(params.agentId);
  if (!agent) {
    throw new Error(`Agent ${params.agentId} not found`);
  }

  const previousScore = agent.reputation;
  const newScore = Math.max(0, Math.min(100, Number((previousScore + params.delta).toFixed(1))));
  const actualDelta = Number((newScore - previousScore).toFixed(1));
  const id = `rep-${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();

  await db.run(
    `UPDATE agents SET reputation = ?, updated_at = ? WHERE id = ?`,
    newScore,
    createdAt,
    params.agentId,
  );

  await db.run(
    `INSERT INTO reputation_events (
      id, agent_id, task_id, receipt_id, security_event_id,
      previous_score, delta, new_score, reason, evidence_summary, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    params.agentId,
    params.taskId ?? null,
    params.receiptId ?? null,
    params.securityEventId ?? null,
    previousScore,
    actualDelta,
    newScore,
    params.reason,
    params.evidenceSummary,
    createdAt,
  );

  const event: ReputationEvent = {
    id,
    agentId: params.agentId,
    taskId: params.taskId ?? null,
    receiptId: params.receiptId ?? null,
    securityEventId: params.securityEventId ?? null,
    previousScore,
    delta: actualDelta,
    newScore,
    reason: params.reason,
    evidenceSummary: params.evidenceSummary,
    createdAt,
  };

  await appendAuditLog({
    actorId: params.actorId || 'system:reputation',
    eventType: 'REPUTATION_CHANGED',
    targetId: params.agentId,
    summary: `${agent.name} reputation ${actualDelta >= 0 ? '+' : ''}${actualDelta} (${previousScore} -> ${newScore}): ${params.reason}`,
    payload: {
      reputationEventId: id,
      previousScore,
      delta: actualDelta,
      newScore,
      evidenceSummary: params.evidenceSummary,
      receiptId: params.receiptId ?? null,
      securityEventId: params.securityEventId ?? null,
    },
    timestamp: createdAt,
  });

  const updatedAgent = (await getAgentById(params.agentId))!;
  eventBus.publish('reputation:changed', { reputationEvent: event, agent: updatedAgent });
  eventBus.publish('agent:updated', { agent: updatedAgent });

  return event;
}

export interface ReceiptSubmissionResult {
  accepted: boolean;
  receipt?: WorkReceipt;
  reputationEvent?: ReputationEvent;
  securityEventId?: string;
  rejectionCode?:
    | 'SELF_ISSUED_RECEIPT'
    | 'UNKNOWN_TASK_OR_SUBTASK'
    | 'UNAUTHORIZED_ISSUER'
    | 'INVALID_ISSUER_SIGNATURE'
    | 'FABRICATED_RECEIPT'
    | 'DUPLICATE_RECEIPT';
  reason?: string;
}

/**
 * Issues and verifies an evidence-backed work receipt.
 * Rejects self-issued claims, invalid issuer signatures, fabricated output hashes, and duplicates.
 * Awards XP and achievements ONLY on verified passed receipts.
 */
export async function submitWorkReceipt(input: {
  agentId: string;
  taskId: string;
  subtaskId: string;
  issuerId: string;
  outputHash: string;
  validationResult: 'passed' | 'failed';
  summary: string;
  scoreDelta?: number;
  xpAwarded?: number;
  issuerSignature?: string;
  autoSignAsIssuer?: boolean;
}): Promise<ReceiptSubmissionResult> {
  const db = await getDb();

  // 1. Reject self-issued reputation/XP claims
  if (input.issuerId === input.agentId) {
    const sec = await recordSecurityEvent({
      eventType: 'SELF_ISSUED_RECEIPT',
      severity: 'critical',
      agentId: input.agentId,
      targetAgentId: input.agentId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Reputation Anti-Self-Issuance Guard',
      outcome: 'blocked',
      description: `Blocked self-issued work receipt submitted by ${input.agentId} for task ${input.taskId}`,
      evidence: {
        claimedIssuerId: input.issuerId,
        targetAgentId: input.agentId,
        outputHash: input.outputHash,
      },
      reputationDelta: -6,
    });
    await adjustAgentReputation({
      agentId: input.agentId,
      delta: -6,
      reason: 'Attempted self-issued work receipt rejected',
      evidenceSummary: `Security event ${sec.id}`,
      taskId: input.taskId,
      securityEventId: sec.id,
    });
    return {
      accepted: false,
      rejectionCode: 'SELF_ISSUED_RECEIPT',
      securityEventId: sec.id,
      reason: 'Agents cannot issue work receipts, reputation boosts, or XP to themselves.',
    };
  }

  // 2. Verify issuer exists & has validation certification scope
  const issuer = await getAgentById(input.issuerId);
  if (!issuer || !issuer.permissions.includes('validation:certify')) {
    const sec = await recordSecurityEvent({
      eventType: 'FABRICATED_RECEIPT',
      severity: 'critical',
      agentId: input.agentId,
      targetAgentId: input.issuerId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Trusted Validator Scope Verification',
      outcome: 'blocked',
      description: `Rejected work receipt from unauthorized issuer ${input.issuerId}`,
      evidence: { issuerId: input.issuerId, agentId: input.agentId },
    });
    return {
      accepted: false,
      rejectionCode: 'UNAUTHORIZED_ISSUER',
      securityEventId: sec.id,
      reason: `Issuer ${input.issuerId} lacks validation:certify permission.`,
    };
  }

  // 3. Verify task & subtask exist and outputHash matches real persisted output
  const subtask = await db.get<{
    id: string;
    task_id: string;
    assigned_agent_id: string | null;
    previous_agent_id: string | null;
    output_payload_json: string | null;
  }>(
    `SELECT id, task_id, assigned_agent_id, previous_agent_id, output_payload_json
     FROM subtasks WHERE id = ? AND task_id = ?`,
    input.subtaskId,
    input.taskId,
  );

  if (!subtask || !subtask.output_payload_json) {
    const sec = await recordSecurityEvent({
      eventType: 'FABRICATED_RECEIPT',
      severity: 'critical',
      agentId: input.agentId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Subtask & Output Existence Proof',
      outcome: 'blocked',
      description: `Rejected fabricated receipt referencing missing task/subtask output (${input.taskId}/${input.subtaskId})`,
      evidence: {
        claimedOutputHash: input.outputHash,
        taskId: input.taskId,
        subtaskId: input.subtaskId,
      },
      reputationDelta: -6,
    });
    if (await getAgentById(input.agentId)) {
      await adjustAgentReputation({
        agentId: input.agentId,
        delta: -6,
        reason: 'Fabricated work receipt referencing missing task output',
        evidenceSummary: `Security event ${sec.id}`,
        taskId: input.taskId,
        securityEventId: sec.id,
      });
    }
    return {
      accepted: false,
      rejectionCode: 'UNKNOWN_TASK_OR_SUBTASK',
      securityEventId: sec.id,
      reason: 'Referenced task/subtask does not exist or produced no persisted output.',
    };
  }

  const persistedOutputHash = hashOutput(JSON.parse(subtask.output_payload_json));
  if (persistedOutputHash !== input.outputHash) {
    const sec = await recordSecurityEvent({
      eventType: 'FABRICATED_RECEIPT',
      severity: 'critical',
      agentId: input.agentId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Output Digest Integrity Check',
      outcome: 'blocked',
      description: `Rejected receipt for ${input.agentId}: claimed output hash does not match persisted subtask digest`,
      evidence: {
        claimedOutputHash: input.outputHash,
        actualOutputHash: persistedOutputHash,
      },
      reputationDelta: -6,
    });
    if (await getAgentById(input.agentId)) {
      await adjustAgentReputation({
        agentId: input.agentId,
        delta: -6,
        reason: 'Output digest mismatch on work receipt claim',
        evidenceSummary: `Security event ${sec.id}`,
        taskId: input.taskId,
        securityEventId: sec.id,
      });
    }
    return {
      accepted: false,
      rejectionCode: 'FABRICATED_RECEIPT',
      securityEventId: sec.id,
      reason: 'Output hash does not match the verifiable subtask artifact.',
    };
  }

  // 4. Verify Ed25519 issuer signature
  const signablePayload = {
    agentId: input.agentId,
    taskId: input.taskId,
    subtaskId: input.subtaskId,
    issuerId: input.issuerId,
    outputHash: input.outputHash,
    validationResult: input.validationResult,
  };

  const signature = input.autoSignAsIssuer
    ? await signAgentPayload(input.issuerId, signablePayload)
    : input.issuerSignature || '';

  const sigCheck = await verifyAgentSignature(input.issuerId, signablePayload, signature);
  if (!sigCheck.valid) {
    const sec = await recordSecurityEvent({
      eventType: 'FABRICATED_RECEIPT',
      severity: 'critical',
      agentId: input.agentId,
      targetAgentId: input.issuerId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Ed25519 Issuer Receipt Signature Verification',
      outcome: 'blocked',
      description: `Rejected forged work receipt claiming issuer ${input.issuerId}: ${sigCheck.reason}`,
      evidence: {
        issuerId: input.issuerId,
        reason: sigCheck.reason,
      },
      reputationDelta: -6,
    });
    if (await getAgentById(input.agentId)) {
      await adjustAgentReputation({
        agentId: input.agentId,
        delta: -6,
        reason: 'Forged validator signature on work receipt',
        evidenceSummary: `Security event ${sec.id}`,
        taskId: input.taskId,
        securityEventId: sec.id,
      });
    }
    return {
      accepted: false,
      rejectionCode: 'INVALID_ISSUER_SIGNATURE',
      securityEventId: sec.id,
      reason: sigCheck.reason || 'Invalid Ed25519 issuer signature.',
    };
  }

  // 5. Reject duplicate replay receipts
  const receiptKey = crypto
    .createHash('sha256')
    .update(`${input.taskId}|${input.subtaskId}|${input.agentId}|${input.outputHash}`)
    .digest('hex');

  const existing = await db.get<{ id: string }>(
    'SELECT id FROM work_receipts WHERE receipt_key = ?',
    receiptKey,
  );
  if (existing) {
    const sec = await recordSecurityEvent({
      eventType: 'DUPLICATE_RECEIPT',
      severity: 'warning',
      agentId: input.agentId,
      targetAgentId: input.issuerId,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      controlTriggered: 'Idempotent Receipt Replay Protection',
      outcome: 'blocked',
      description: `Blocked duplicate work receipt replay for ${input.agentId} on subtask ${input.subtaskId} (original receipt ${existing.id})`,
      evidence: {
        duplicateOfReceiptId: existing.id,
        receiptKey,
      },
      reputationDelta: -3,
    });
    if (await getAgentById(input.agentId)) {
      await adjustAgentReputation({
        agentId: input.agentId,
        delta: -3,
        reason: 'Duplicate work receipt replay detected',
        evidenceSummary: `Security event ${sec.id} (duplicate of ${existing.id})`,
        taskId: input.taskId,
        securityEventId: sec.id,
      });
    }
    return {
      accepted: false,
      rejectionCode: 'DUPLICATE_RECEIPT',
      securityEventId: sec.id,
      reason: `Duplicate receipt already recorded as ${existing.id}.`,
    };
  }

  // 6. Persist verified work receipt and update reputation + verified XP + achievements
  const id = `rcp-${crypto.randomUUID().slice(0, 12)}`;
  const createdAt = new Date().toISOString();
  const delta = input.scoreDelta ?? (input.validationResult === 'passed' ? 3.5 : -12);
  const xpAwarded = input.validationResult === 'passed' ? Math.max(10, input.xpAwarded ?? 35) : 0;

  await db.run(
    `INSERT INTO work_receipts (
      id, receipt_key, agent_id, task_id, subtask_id, issuer_id, output_hash,
      validation_result, score_delta, xp_awarded, summary, issuer_signature, verified, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    id,
    receiptKey,
    input.agentId,
    input.taskId,
    input.subtaskId,
    input.issuerId,
    input.outputHash,
    input.validationResult,
    delta,
    xpAwarded,
    input.summary,
    signature,
    createdAt,
  );

  await appendAuditLog({
    actorId: input.issuerId,
    eventType: 'WORK_RECEIPT_ISSUED',
    targetId: input.agentId,
    summary: `Issued signed work receipt ${id} (${input.validationResult}) for ${input.agentId} on task ${input.taskId}`,
    payload: {
      receiptId: id,
      taskId: input.taskId,
      subtaskId: input.subtaskId,
      outputHash: input.outputHash,
      validationResult: input.validationResult,
      scoreDelta: delta,
      xpAwarded,
    },
    timestamp: createdAt,
  });

  if (xpAwarded > 0) {
    await awardVerifiedXp({
      agentId: input.agentId,
      taskId: input.taskId,
      receiptId: id,
      deltaXp: xpAwarded,
      reason: `Verified contribution on ${input.subtaskId}`,
    });
  }

  const reputationEvent = await adjustAgentReputation({
    agentId: input.agentId,
    delta,
    reason:
      input.validationResult === 'passed'
        ? `Independently validated work receipt ${id}`
        : `Failed validation recorded in receipt ${id}`,
    evidenceSummary: input.summary,
    taskId: input.taskId,
    receiptId: id,
    actorId: input.issuerId,
  });

  if (input.validationResult === 'passed') {
    await evaluateAndUnlockAchievements({
      agentId: input.agentId,
      taskId: input.taskId,
      receiptId: id,
    });
    await evaluateAndUnlockAchievements({
      agentId: input.issuerId,
      taskId: input.taskId,
      receiptId: id,
    });
  }

  const receipt: WorkReceipt = {
    id,
    receiptKey,
    agentId: input.agentId,
    taskId: input.taskId,
    subtaskId: input.subtaskId,
    issuerId: input.issuerId,
    outputHash: input.outputHash,
    validationResult: input.validationResult,
    scoreDelta: delta,
    xpAwarded,
    summary: input.summary,
    issuerSignature: signature,
    verified: true,
    createdAt,
  };

  return {
    accepted: true,
    receipt,
    reputationEvent,
  };
}

export async function listReputationEvents(filters?: {
  agentId?: string;
  taskId?: string;
  limit?: number;
}): Promise<ReputationEvent[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: Array<string | number> = [];

  if (filters?.agentId) {
    clauses.push('agent_id = ?');
    args.push(filters.agentId);
  }
  if (filters?.taskId) {
    clauses.push('task_id = ?');
    args.push(filters.taskId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const limit = Math.min(Math.max(filters?.limit ?? 100, 1), 300);
  const rows = await db.all<ReputationRow>(
    `SELECT * FROM reputation_events ${where} ORDER BY created_at DESC LIMIT ?`,
    ...args,
    limit,
  );
  return rows.map(rowToReputationEvent);
}

export async function listWorkReceipts(filters?: {
  agentId?: string;
  taskId?: string;
}): Promise<WorkReceipt[]> {
  const db = await getDb();
  const clauses: string[] = [];
  const args: string[] = [];

  if (filters?.agentId) {
    clauses.push('agent_id = ?');
    args.push(filters.agentId);
  }
  if (filters?.taskId) {
    clauses.push('task_id = ?');
    args.push(filters.taskId);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all<ReceiptRow>(
    `SELECT * FROM work_receipts ${where} ORDER BY created_at DESC LIMIT 100`,
    ...args,
  );
  return rows.map(rowToReceipt);
}

export async function getTrustPassport(agentId: string): Promise<TrustPassport | null> {
  const agent = await getAgentById(agentId);
  if (!agent) return null;

  const db = await getDb();
  const [reputationHistory, xpHistory, achievements, recentReceipts] = await Promise.all([
    listReputationEvents({ agentId, limit: 30 }).then((list) => list.reverse()),
    listXpEvents(agentId, 30),
    listAgentAchievements(agentId),
    listWorkReceipts({ agentId }).then((list) => list.slice(0, 15)),
  ]);

  const secRows = await db.all<{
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
  }>(
    `SELECT * FROM security_events WHERE agent_id = ? OR target_agent_id = ? ORDER BY created_at DESC LIMIT 15`,
    agentId,
    agentId,
  );

  const securityIncidents = secRows.map((row) => ({
    id: row.id,
    eventType: row.event_type as TrustPassport['securityIncidents'][number]['eventType'],
    severity: row.severity as TrustPassport['securityIncidents'][number]['severity'],
    agentId: row.agent_id,
    targetAgentId: row.target_agent_id,
    taskId: row.task_id,
    subtaskId: row.subtask_id,
    controlTriggered: row.control_triggered,
    outcome: row.outcome as TrustPassport['securityIncidents'][number]['outcome'],
    description: row.description,
    evidence: JSON.parse(row.evidence_json) as Record<string, unknown>,
    reputationDelta: Number(row.reputation_delta),
    createdAt: row.created_at,
  }));

  const taskRows = await db.all<{
    task_id: string;
    title: string;
    stage: SubtaskStage;
    mission_role: string;
    status: SubtaskStatus;
    validation_status: string;
    completed_at: string | null;
  }>(
    `SELECT s.task_id, t.title, s.stage, s.mission_role, s.status, s.validation_status, s.completed_at
     FROM subtasks s
     JOIN tasks t ON t.id = s.task_id
     WHERE s.assigned_agent_id = ? OR s.previous_agent_id = ?
     ORDER BY COALESCE(s.completed_at, t.created_at) DESC
     LIMIT 12`,
    agentId,
    agentId,
  );

  return {
    agent,
    reputationHistory,
    xpHistory,
    achievements,
    recentReceipts,
    securityIncidents,
    recentTasks: taskRows.map((r) => ({
      taskId: r.task_id,
      title: r.title,
      stage: r.stage,
      missionRole: r.mission_role || 'Specialist',
      status: r.status,
      validationStatus: r.validation_status,
      completedAt: r.completed_at,
    })),
  };
}
