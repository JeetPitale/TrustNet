import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { appendAuditLog } from '../audit/auditService.js';
import { eventBus } from '../events/eventBus.js';
import type {
  AchievementBadgeKey,
  AchievementRecord,
  AgentClass,
  AgentRank,
  SkillNode,
  XpEvent,
} from '../types/domain.js';

export function computeRankForXp(xp: number): AgentRank {
  if (xp >= 900) return 'Legend';
  if (xp >= 500) return 'Sentinel';
  if (xp >= 250) return 'Elite';
  if (xp >= 100) return 'Specialist';
  return 'Recruit';
}

export function defaultDistrictForClass(
  agentClass: AgentClass,
  isQuarantined: boolean,
  isBusy: boolean,
  isAdversary: boolean,
): 'guild' | 'missions' | 'command' | 'vault' | 'arena' {
  if (isQuarantined || isAdversary) return 'arena';
  if (isBusy) return 'command';
  if (agentClass === 'Guardian') return 'vault';
  if (agentClass === 'Architect' || agentClass === 'Engineer') return 'missions';
  return 'guild';
}

export function buildSkillTree(
  agentClass: AgentClass,
  tasksCompleted: number,
  xp: number,
): SkillNode[] {
  const tier2 = tasksCompleted >= 1 || xp >= 100;
  const tier3 = tasksCompleted >= 3 || xp >= 500;

  const catalog: Record<AgentClass, SkillNode[]> = {
    Scout: [
      {
        id: 'scout-t1',
        name: 'Reconnaissance Scan',
        tier: 1,
        unlocked: true,
        requirement: 'Active Scout license',
        description: 'Screen synthetic vendor catalogs and filter ineligible options.',
      },
      {
        id: 'scout-t2',
        name: 'Constraint Telemetry',
        tier: 2,
        unlocked: tier2,
        requirement: '1+ verified mission receipt',
        description: 'Cross-check capacity, dietary, and compliance tags deterministically.',
      },
      {
        id: 'scout-t3',
        name: 'Zero-Blindspot Discovery',
        tier: 3,
        unlocked: tier3,
        requirement: '3+ verified missions or 500+ XP',
        description: 'Priority scouting dispatch with multi-domain vendor provenance.',
      },
    ],
    Architect: [
      {
        id: 'arch-t1',
        name: 'Squad Blueprinting',
        tier: 1,
        unlocked: true,
        requirement: 'Active Architect license',
        description: 'Decompose mission objectives into dependency-ordered subtasks.',
      },
      {
        id: 'arch-t2',
        name: 'Scoped Context Routing',
        tier: 2,
        unlocked: tier2,
        requirement: '1+ verified mission receipt',
        description: 'Partition task inputs so agents only see authorized stage state.',
      },
      {
        id: 'arch-t3',
        name: 'Resilient Topology',
        tier: 3,
        unlocked: tier3,
        requirement: '3+ verified missions or 500+ XP',
        description: 'Zero-downtime fallback orchestration during node quarantine.',
      },
    ],
    Engineer: [
      {
        id: 'eng-t1',
        name: 'Structured Synthesis',
        tier: 1,
        unlocked: true,
        requirement: 'Active Engineer license',
        description: 'Translate constraints and catalogs into actionable system deliverables.',
      },
      {
        id: 'eng-t2',
        name: 'Protocol Integration',
        tier: 2,
        unlocked: tier2,
        requirement: '1+ verified mission receipt',
        description: 'Emit schema-compliant artifacts signed with Ed25519 keys.',
      },
      {
        id: 'eng-t3',
        name: 'Fault-Tolerant Delivery',
        tier: 3,
        unlocked: tier3,
        requirement: '3+ verified missions or 500+ XP',
        description: 'Rapid stage recovery on high-stakes multi-agent missions.',
      },
    ],
    Guardian: [
      {
        id: 'guard-t1',
        name: 'Independent Audit',
        tier: 1,
        unlocked: true,
        requirement: 'validation:certify scope',
        description: 'Recompute line-item totals and reject unverified claims.',
      },
      {
        id: 'guard-t2',
        name: 'Cryptographic Attestation',
        tier: 2,
        unlocked: tier2,
        requirement: '1+ verified mission receipt',
        description: 'Issue Ed25519-signed work receipts anchored to output SHA-256.',
      },
      {
        id: 'guard-t3',
        name: 'Immune Sentinel',
        tier: 3,
        unlocked: tier3,
        requirement: '3+ verified missions or 500+ XP',
        description: 'Real-time anomaly triage and quarantine containment.',
      },
    ],
    Analyst: [
      {
        id: 'ana-t1',
        name: 'Quantitative Allocation',
        tier: 1,
        unlocked: true,
        requirement: 'Active Analyst license',
        description: 'Model budget line items under hard cost ceilings.',
      },
      {
        id: 'ana-t2',
        name: 'Reserve Optimization',
        tier: 2,
        unlocked: tier2,
        requirement: '1+ verified mission receipt',
        description: 'Preserve mandatory contingency buffers and balanced cost ratios.',
      },
      {
        id: 'ana-t3',
        name: 'Precision Ledger',
        tier: 3,
        unlocked: tier3,
        requirement: '3+ verified missions or 500+ XP',
        description: 'Zero-discrepancy financial verification across complex constraints.',
      },
    ],
  };

  return catalog[agentClass] || catalog.Scout;
}

/**
 * Awards XP strictly from a verified, passed work receipt already persisted in SQLite.
 * Never awards XP for unverified work, message volume, or rejected claims.
 */
export function awardVerifiedXp(params: {
  agentId: string;
  taskId: string;
  receiptId: string;
  deltaXp: number;
  reason: string;
}): XpEvent | null {
  const db = getDb();
  if (params.deltaXp <= 0) return null;

  const receipt = db
    .prepare(
      `SELECT id FROM work_receipts
       WHERE id = ? AND agent_id = ? AND verified = 1 AND validation_result = 'passed'`,
    )
    .get(params.receiptId, params.agentId) as { id: string } | undefined;

  if (!receipt) {
    throw new Error(
      `Cannot award XP without a verified passed work receipt (receipt=${params.receiptId}, agent=${params.agentId})`,
    );
  }

  const agentRow = db
    .prepare(`SELECT xp, rank, agent_class, tasks_completed, name FROM agents WHERE id = ?`)
    .get(params.agentId) as
    | {
        xp: number;
        rank: AgentRank;
        agent_class: AgentClass;
        tasks_completed: number;
        name: string;
      }
    | undefined;
  if (!agentRow) return null;

  const previousXp = Number(agentRow.xp);
  const newXp = previousXp + Math.round(params.deltaXp);
  const previousRank = agentRow.rank;
  const newRank = computeRankForXp(newXp);
  const updatedTree = buildSkillTree(agentRow.agent_class, agentRow.tasks_completed, newXp);
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE agents SET xp = ?, rank = ?, skill_tree_json = ?, updated_at = ? WHERE id = ?`,
  ).run(newXp, newRank, JSON.stringify(updatedTree), now, params.agentId);

  db.prepare(`UPDATE work_receipts SET xp_awarded = ? WHERE id = ?`).run(
    Math.round(params.deltaXp),
    params.receiptId,
  );

  const id = `xp-${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO xp_events (
      id, agent_id, task_id, receipt_id, previous_xp, delta_xp, new_xp,
      previous_rank, new_rank, reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.agentId,
    params.taskId,
    params.receiptId,
    previousXp,
    Math.round(params.deltaXp),
    newXp,
    previousRank,
    newRank,
    params.reason,
    now,
  );

  appendAuditLog({
    actorId: 'system:progression',
    eventType: previousRank !== newRank ? 'AGENT_RANK_PROMOTED' : 'XP_AWARDED',
    targetId: params.agentId,
    summary:
      previousRank !== newRank
        ? `${agentRow.name} earned +${Math.round(params.deltaXp)} verified XP and promoted ${previousRank} -> ${newRank}`
        : `${agentRow.name} earned +${Math.round(params.deltaXp)} verified XP (${previousXp} -> ${newXp})`,
    payload: {
      receiptId: params.receiptId,
      taskId: params.taskId,
      previousXp,
      newXp,
      previousRank,
      newRank,
    },
    timestamp: now,
  });

  const xpEvent: XpEvent = {
    id,
    agentId: params.agentId,
    taskId: params.taskId,
    receiptId: params.receiptId,
    previousXp,
    deltaXp: Math.round(params.deltaXp),
    newXp,
    previousRank,
    newRank,
    reason: params.reason,
    createdAt: now,
  };

  eventBus.publish('reputation:changed', { xpEvent });
  return xpEvent;
}

const ACHIEVEMENT_DEFS: Record<
  AchievementBadgeKey,
  { title: string; description: string }
> = {
  first_mission_completed: {
    title: 'First Mission Completed',
    description: 'Completed and passed independent verification on an Agentverse mission.',
  },
  reliable_teammate: {
    title: 'Reliable Teammate',
    description: 'Delivered 2+ independently verified mission stages with consistent reliability.',
  },
  security_sentinel: {
    title: 'Security Sentinel',
    description: 'Protected network integrity through independent validation receipts or threat interception.',
  },
  accuracy_specialist: {
    title: 'Accuracy Specialist',
    description: 'Passed strict mathematical and constraint validation on a quantitative allocation stage.',
  },
  trusted_collaborator: {
    title: 'Trusted Collaborator',
    description: 'Achieved 90+ Trust Score supported by multiple signed work receipts.',
  },
  resilient_squad: {
    title: 'Resilient Squad',
    description: 'Stepped in during automatic agent replacement and rescued an active mission cleanly.',
  },
};

function unlockBadge(params: {
  agentId: string;
  badgeKey: AchievementBadgeKey;
  evidenceType: AchievementRecord['evidenceType'];
  evidenceId: string;
  evidenceSummary: string;
  taskId?: string | null;
}): AchievementRecord | null {
  const db = getDb();
  const existing = db
    .prepare(`SELECT id FROM achievements WHERE agent_id = ? AND badge_key = ?`)
    .get(params.agentId, params.badgeKey) as { id: string } | undefined;
  if (existing) return null;

  const def = ACHIEVEMENT_DEFS[params.badgeKey];
  const id = `ach-${crypto.randomUUID().slice(0, 12)}`;
  const unlockedAt = new Date().toISOString();

  db.prepare(
    `INSERT INTO achievements (
      id, agent_id, badge_key, title, description, evidence_type,
      evidence_id, evidence_summary, task_id, unlocked_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    params.agentId,
    params.badgeKey,
    def.title,
    def.description,
    params.evidenceType,
    params.evidenceId,
    params.evidenceSummary,
    params.taskId ?? null,
    unlockedAt,
  );

  appendAuditLog({
    actorId: 'system:achievements',
    eventType: 'ACHIEVEMENT_UNLOCKED',
    targetId: params.agentId,
    summary: `Unlocked "${def.title}" for ${params.agentId} backed by ${params.evidenceType} ${params.evidenceId}`,
    payload: {
      achievementId: id,
      badgeKey: params.badgeKey,
      evidenceType: params.evidenceType,
      evidenceId: params.evidenceId,
    },
    timestamp: unlockedAt,
  });

  const rec: AchievementRecord = {
    id,
    agentId: params.agentId,
    badgeKey: params.badgeKey,
    title: def.title,
    description: def.description,
    evidenceType: params.evidenceType,
    evidenceId: params.evidenceId,
    evidenceSummary: params.evidenceSummary,
    taskId: params.taskId ?? null,
    unlockedAt,
  };
  eventBus.publish('reputation:changed', { achievement: rec });
  return rec;
}

export function evaluateAndUnlockAchievements(params: {
  agentId: string;
  taskId?: string | null;
  receiptId?: string | null;
  securityEventId?: string | null;
}): AchievementRecord[] {
  const db = getDb();
  const unlocked: AchievementRecord[] = [];
  const agent = db
    .prepare(`SELECT id, reputation, agent_class, tasks_failed FROM agents WHERE id = ?`)
    .get(params.agentId) as
    | { id: string; reputation: number; agent_class: AgentClass; tasks_failed: number }
    | undefined;
  if (!agent) return unlocked;

  const passedReceipts = db
    .prepare(
      `SELECT r.id, r.task_id, r.subtask_id, s.stage, s.previous_agent_id
       FROM work_receipts r
       LEFT JOIN subtasks s ON s.id = r.subtask_id
       WHERE r.agent_id = ? AND r.verified = 1 AND r.validation_result = 'passed'
       ORDER BY r.created_at DESC`,
    )
    .all(params.agentId) as unknown as Array<{
    id: string;
    task_id: string;
    subtask_id: string;
    stage: string | null;
    previous_agent_id: string | null;
  }>;

  if (passedReceipts.length >= 1) {
    const first = passedReceipts[0];
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'first_mission_completed',
      evidenceType: 'receipt',
      evidenceId: first.id,
      evidenceSummary: `Verified work receipt ${first.id} on task ${first.task_id}`,
      taskId: first.task_id,
    });
    if (b) unlocked.push(b);
  }

  if (passedReceipts.length >= 2) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'reliable_teammate',
      evidenceType: 'receipt',
      evidenceId: passedReceipts[0].id,
      evidenceSummary: `${passedReceipts.length} verified passed receipts on record`,
      taskId: passedReceipts[0].task_id,
    });
    if (b) unlocked.push(b);
  }

  const budgetReceipt = passedReceipts.find((r) => r.stage === 'budgeting');
  if (budgetReceipt) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'accuracy_specialist',
      evidenceType: 'receipt',
      evidenceId: budgetReceipt.id,
      evidenceSummary: `Passed arithmetic & constraint audit on budgeting stage (${budgetReceipt.id})`,
      taskId: budgetReceipt.task_id,
    });
    if (b) unlocked.push(b);
  }

  const rescueReceipt = passedReceipts.find((r) => Boolean(r.previous_agent_id));
  if (rescueReceipt) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'resilient_squad',
      evidenceType: 'receipt',
      evidenceId: rescueReceipt.id,
      evidenceSummary: `Automatically replaced ${rescueReceipt.previous_agent_id} and completed stage (${rescueReceipt.id})`,
      taskId: rescueReceipt.task_id,
    });
    if (b) unlocked.push(b);
  }

  if (agent.reputation >= 90 && passedReceipts.length >= 2) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'trusted_collaborator',
      evidenceType: 'receipt',
      evidenceId: passedReceipts[0].id,
      evidenceSummary: `Trust Score ${agent.reputation} verified across ${passedReceipts.length} signed receipts`,
      taskId: passedReceipts[0].task_id,
    });
    if (b) unlocked.push(b);
  }

  // Security Sentinel: awarded to Guardians/validators who certify >=2 work receipts or block bad work/impersonation
  const issuedValidations = db
    .prepare(
      `SELECT id, task_id FROM work_receipts WHERE issuer_id = ? AND verified = 1 ORDER BY created_at DESC`,
    )
    .all(params.agentId) as unknown as Array<{ id: string; task_id: string }>;
  const secInterceptions = db
    .prepare(
      `SELECT id, task_id FROM security_events
       WHERE target_agent_id = ? AND event_type IN ('VALIDATION_FAILED', 'IMPERSONATION_ATTEMPT')
       ORDER BY created_at DESC`,
    )
    .all(params.agentId) as unknown as Array<{ id: string; task_id: string | null }>;

  if (secInterceptions.length >= 1) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'security_sentinel',
      evidenceType: 'security_event',
      evidenceId: secInterceptions[0].id,
      evidenceSummary: `Intercepted security violation (${secInterceptions[0].id})`,
      taskId: secInterceptions[0].task_id,
    });
    if (b) unlocked.push(b);
  } else if (issuedValidations.length >= 2) {
    const b = unlockBadge({
      agentId: params.agentId,
      badgeKey: 'security_sentinel',
      evidenceType: 'receipt',
      evidenceId: issuedValidations[0].id,
      evidenceSummary: `Independently audited and signed ${issuedValidations.length} work receipts`,
      taskId: issuedValidations[0].task_id,
    });
    if (b) unlocked.push(b);
  }

  return unlocked;
}

export function listAgentAchievements(agentId: string): AchievementRecord[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM achievements WHERE agent_id = ? ORDER BY unlocked_at DESC`)
    .all(agentId) as unknown as Array<{
    id: string;
    agent_id: string;
    badge_key: AchievementBadgeKey;
    title: string;
    description: string;
    evidence_type: AchievementRecord['evidenceType'];
    evidence_id: string;
    evidence_summary: string;
    task_id: string | null;
    unlocked_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    agentId: r.agent_id,
    badgeKey: r.badge_key,
    title: r.title,
    description: r.description,
    evidenceType: r.evidence_type,
    evidenceId: r.evidence_id,
    evidenceSummary: r.evidence_summary,
    taskId: r.task_id,
    unlockedAt: r.unlocked_at,
  }));
}

export function listXpEvents(agentId: string, limit = 30): XpEvent[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM xp_events WHERE agent_id = ? ORDER BY created_at DESC LIMIT ?`)
    .all(agentId, limit) as unknown as Array<{
    id: string;
    agent_id: string;
    task_id: string | null;
    receipt_id: string;
    previous_xp: number;
    delta_xp: number;
    new_xp: number;
    previous_rank: AgentRank;
    new_rank: AgentRank;
    reason: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    agentId: r.agent_id,
    taskId: r.task_id,
    receiptId: r.receipt_id,
    previousXp: Number(r.previous_xp),
    deltaXp: Number(r.delta_xp),
    newXp: Number(r.new_xp),
    previousRank: r.previous_rank,
    newRank: r.new_rank,
    reason: r.reason,
    createdAt: r.created_at,
  }));
}
