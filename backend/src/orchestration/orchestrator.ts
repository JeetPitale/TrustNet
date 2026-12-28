import crypto from 'node:crypto';
import { waitUntil } from '@vercel/functions';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { appendAuditLog } from '../audit/auditService.js';
import { eventBus } from '../events/eventBus.js';
import {
  discoverQualifiedAgents,
  getAgentById,
  incrementAgentTaskCounter,
  setAgentMissionState,
  signAgentPayload,
  verifyAgentSignature,
} from '../identity/identityService.js';
import { authorizeAgentAction } from '../auth/authService.js';
import { evaluateAndUnlockAchievements } from '../reputation/progressionService.js';
import {
  adjustAgentReputation,
  hashOutput,
  submitWorkReceipt,
} from '../reputation/reputationService.js';
import { recordSecurityEvent } from '../security/securityService.js';
import { quarantineAgent } from '../security/quarantineService.js';
import {
  getExecutionModeLabel,
  runBudgetAgentStep,
  runResearchAgentStep,
  runVerificationAgentStep,
  type BudgetOutput,
  type ResearchOutput,
  type VerificationOutput,
} from '../llm/llmAdapter.js';
import {
  validateBudgetOutput,
  validateResearchOutput,
  validateVerificationOutput,
} from '../validation/validationService.js';
import type {
  AgentClass,
  AgentDNA,
  ApprovalRequest,
  CollaborationEdge,
  MessageKind,
  MessageRecord,
  MissionPhase,
  QuestDifficulty,
  SubtaskRecord,
  SubtaskStage,
  SubtaskStatus,
  TaskConstraints,
  TaskRecord,
  TaskStatus,
} from '../types/domain.js';

const taskWaiters = new Map<string, Array<() => void>>();

function notifyTaskWaiters(taskId: string): void {
  const waiters = taskWaiters.get(taskId);
  if (waiters) {
    taskWaiters.delete(taskId);
    for (const resolve of waiters) {
      resolve();
    }
  }
}

function waitForTaskSignal(taskId: string, timeoutMs = 15000): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      const list = taskWaiters.get(taskId) || [];
      taskWaiters.set(
        taskId,
        list.filter((fn) => fn !== done),
      );
      resolve();
    }, timeoutMs);

    const done = () => {
      clearTimeout(timer);
      resolve();
    };

    const list = taskWaiters.get(taskId) || [];
    list.push(done);
    taskWaiters.set(taskId, list);
  });
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface TaskRow {
  id: string;
  title: string;
  objective: string;
  submitted_by: string;
  status: string;
  coordinator_id: string;
  mission_phase: string;
  paradox_summary: string | null;
  difficulty: string;
  required_classes_json: string;
  completion_criteria_json: string;
  estimated_effort: string;
  verification_requirements: string;
  xp_reward: number;
  constraints_json: string;
  selected_agent_ids_json: string;
  progress_pct: number;
  execution_mode: string;
  final_result_json: string | null;
  error_summary: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface SubtaskRow {
  id: string;
  task_id: string;
  stage: string;
  title: string;
  mission_role: string;
  required_class: string;
  assigned_agent_id: string | null;
  previous_agent_id: string | null;
  depends_on_json: string;
  required_capability: string;
  required_permission: string;
  status: string;
  access_revoked: number;
  input_payload_json: string | null;
  output_payload_json: string | null;
  decision_summary: string | null;
  validation_status: string;
  validation_notes: string | null;
  started_at: string | null;
  completed_at: string | null;
}

function rowToTask(row: TaskRow): TaskRecord {
  return {
    id: row.id,
    title: row.title,
    objective: row.objective,
    submittedBy: row.submitted_by,
    status: row.status as TaskStatus,
    coordinatorId: row.coordinator_id || 'agent-paradox',
    missionPhase: (row.mission_phase || 'completed') as MissionPhase,
    paradoxSummary: row.paradox_summary || null,
    difficulty: (row.difficulty || 'Standard') as QuestDifficulty,
    requiredClasses: JSON.parse(
      row.required_classes_json || '["Scout","Analyst","Guardian"]',
    ) as AgentClass[],
    completionCriteria: JSON.parse(row.completion_criteria_json || '[]') as string[],
    estimatedEffort: row.estimated_effort || '3 Stages • Automated Audit',
    verificationRequirements:
      row.verification_requirements || 'Independent Guardian validation + Ed25519 receipts',
    xpReward: Number(row.xp_reward || 60),
    constraints: JSON.parse(row.constraints_json) as TaskConstraints,
    selectedAgentIds: JSON.parse(row.selected_agent_ids_json) as string[],
    progressPct: Number(row.progress_pct),
    executionMode: row.execution_mode,
    finalResult: row.final_result_json
      ? (JSON.parse(row.final_result_json) as Record<string, unknown>)
      : null,
    errorSummary: row.error_summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}

function rowToSubtask(row: SubtaskRow): SubtaskRecord {
  return {
    id: row.id,
    taskId: row.task_id,
    stage: row.stage as SubtaskStage,
    title: row.title,
    missionRole: row.mission_role || 'Specialist',
    requiredClass: (row.required_class || 'Scout') as AgentClass,
    assignedAgentId: row.assigned_agent_id,
    previousAgentId: row.previous_agent_id,
    dependsOn: JSON.parse(row.depends_on_json) as SubtaskStage[],
    requiredCapability: row.required_capability,
    requiredPermission: row.required_permission as SubtaskRecord['requiredPermission'],
    status: row.status as SubtaskStatus,
    accessRevoked: Boolean(row.access_revoked),
    inputPayload: row.input_payload_json
      ? (JSON.parse(row.input_payload_json) as Record<string, unknown>)
      : null,
    outputPayload: row.output_payload_json
      ? (JSON.parse(row.output_payload_json) as Record<string, unknown>)
      : null,
    decisionSummary: row.decision_summary,
    validationStatus: row.validation_status as SubtaskRecord['validationStatus'],
    validationNotes: row.validation_notes,
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

export async function getTaskById(taskId: string): Promise<{
  task: TaskRecord;
  subtasks: SubtaskRecord[];
  messages: MessageRecord[];
  approvals: ApprovalRequest[];
} | null> {
  const db = await getDb();
  const row = await db.get<TaskRow>('SELECT * FROM tasks WHERE id = ?', taskId);
  if (!row) return null;

  const [subtaskRows, msgRows, appRows] = await Promise.all([
    db.all<SubtaskRow>('SELECT * FROM subtasks WHERE task_id = ?', taskId),
    db.all<{
      id: string;
      task_id: string;
      subtask_id: string | null;
      sender_id: string;
      sender_name: string;
      recipient_id: string | null;
      kind: string;
      summary: string;
      payload_json: string;
      signature: string;
      signature_valid: number;
      execution_mode: string;
      created_at: string;
    }>('SELECT * FROM messages WHERE task_id = ? ORDER BY created_at ASC', taskId),
    db.all<{
      id: string;
      task_id: string;
      subtask_id: string;
      requested_by_agent_id: string;
      action_type: string;
      summary: string;
      details_json: string;
      status: string;
      decided_by: string | null;
      decision_note: string | null;
      created_at: string;
      decided_at: string | null;
    }>('SELECT * FROM approval_requests WHERE task_id = ? ORDER BY created_at DESC', taskId),
  ]);

  return {
    task: rowToTask(row),
    subtasks: subtaskRows.map(rowToSubtask),
    messages: msgRows.map((m) => ({
      id: m.id,
      taskId: m.task_id,
      subtaskId: m.subtask_id,
      senderId: m.sender_id,
      senderName: m.sender_name,
      recipientId: m.recipient_id,
      kind: m.kind as MessageKind,
      summary: m.summary,
      payload: JSON.parse(m.payload_json) as Record<string, unknown>,
      signature: m.signature,
      signatureValid: Boolean(m.signature_valid),
      executionMode: m.execution_mode,
      createdAt: m.created_at,
    })),
    approvals: appRows.map((a) => ({
      id: a.id,
      taskId: a.task_id,
      subtaskId: a.subtask_id,
      requestedByAgentId: a.requested_by_agent_id,
      actionType: a.action_type,
      summary: a.summary,
      details: JSON.parse(a.details_json) as Record<string, unknown>,
      status: a.status as ApprovalRequest['status'],
      decidedBy: a.decided_by,
      decisionNote: a.decision_note,
      createdAt: a.created_at,
      decidedAt: a.decided_at,
    })),
  };
}

export async function listTasks(): Promise<TaskRecord[]> {
  const db = await getDb();
  const rows = await db.all<TaskRow>('SELECT * FROM tasks ORDER BY created_at DESC LIMIT 50');
  return rows.map(rowToTask);
}

export async function listCollaborationEdges(): Promise<CollaborationEdge[]> {
  const db = await getDb();
  const rows = await db.all<{
    source_id: string;
    target_id: string;
    task_id: string;
    task_title: string;
    weight: number;
    active: number;
    blocked: number;
    last_activity_at: string;
  }>('SELECT * FROM collaboration_edges ORDER BY last_activity_at DESC LIMIT 120');

  return rows.map((r) => ({
    sourceId: r.source_id,
    targetId: r.target_id,
    taskId: r.task_id,
    taskTitle: r.task_title,
    weight: Number(r.weight),
    active: Boolean(r.active),
    blocked: Boolean(r.blocked),
    lastActivityAt: r.last_activity_at,
  }));
}

export async function listApprovalRequests(
  status?: 'pending' | 'approved' | 'rejected',
): Promise<ApprovalRequest[]> {
  const db = await getDb();
  type AppRow = {
    id: string;
    task_id: string;
    subtask_id: string;
    requested_by_agent_id: string;
    action_type: string;
    summary: string;
    details_json: string;
    status: string;
    decided_by: string | null;
    decision_note: string | null;
    created_at: string;
    decided_at: string | null;
  };
  const rows = status
    ? await db.all<AppRow>('SELECT * FROM approval_requests WHERE status = ? ORDER BY created_at DESC', status)
    : await db.all<AppRow>('SELECT * FROM approval_requests ORDER BY created_at DESC LIMIT 50');

  return rows.map((a) => ({
    id: a.id,
    taskId: a.task_id,
    subtaskId: a.subtask_id,
    requestedByAgentId: a.requested_by_agent_id,
    actionType: a.action_type,
    summary: a.summary,
    details: JSON.parse(a.details_json) as Record<string, unknown>,
    status: a.status as ApprovalRequest['status'],
    decidedBy: a.decided_by,
    decisionNote: a.decision_note,
    createdAt: a.created_at,
    decidedAt: a.decided_at,
  }));
}

async function upsertEdge(params: {
  sourceId: string;
  targetId: string;
  taskId: string;
  taskTitle: string;
  active: boolean;
  blocked?: boolean;
}): Promise<void> {
  const db = await getDb();
  const id = `edge-${params.taskId}-${params.sourceId}-${params.targetId}`;
  const now = new Date().toISOString();
  const existing = await db.get<{ id: string; weight: number }>(
    'SELECT id, weight FROM collaboration_edges WHERE id = ?',
    id,
  );

  if (existing) {
    await db.run(
      `UPDATE collaboration_edges
       SET weight = ?, active = ?, blocked = ?, last_activity_at = ?
       WHERE id = ?`,
      Number(existing.weight) + 1,
      params.active ? 1 : 0,
      params.blocked ? 1 : 0,
      now,
      id,
    );
  } else {
    await db.run(
      `INSERT INTO collaboration_edges (id, source_id, target_id, task_id, task_title, weight, active, blocked, last_activity_at)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)`,
      id,
      params.sourceId,
      params.targetId,
      params.taskId,
      params.taskTitle,
      params.active ? 1 : 0,
      params.blocked ? 1 : 0,
      now,
    );
  }
}

async function emitTaskUpdate(taskId: string): Promise<void> {
  if (eventBus.listenerCount('event') === 0) return;
  const detail = await getTaskById(taskId);
  if (detail) {
    eventBus.publish('task:updated', detail);
  }
}

async function postSignedAgentMessage(params: {
  taskId: string;
  subtaskId?: string | null;
  senderId: string;
  recipientId?: string | null;
  kind: MessageKind;
  summary: string;
  payload: Record<string, unknown>;
  executionMode?: string;
}): Promise<MessageRecord> {
  const db = await getDb();
  const sender = await getAgentById(params.senderId);
  const senderName = sender ? sender.name : params.senderId;
  const createdAt = new Date().toISOString();
  const id = `msg-${crypto.randomUUID().slice(0, 12)}`;
  const executionMode = params.executionMode || getExecutionModeLabel();

  let signature = 'system-signed';
  let signatureValid = true;
  if (sender) {
    const signable = {
      taskId: params.taskId,
      subtaskId: params.subtaskId ?? null,
      senderId: params.senderId,
      recipientId: params.recipientId ?? null,
      kind: params.kind,
      summary: params.summary,
      payload: params.payload,
    };
    signature = await signAgentPayload(params.senderId, signable);
    signatureValid = (await verifyAgentSignature(params.senderId, signable, signature)).valid;
  }

  await db.run(
    `INSERT INTO messages (
      id, task_id, subtask_id, sender_id, sender_name, recipient_id, kind,
      summary, payload_json, signature, signature_valid, execution_mode, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    params.taskId,
    params.subtaskId ?? null,
    params.senderId,
    senderName,
    params.recipientId ?? null,
    params.kind,
    params.summary,
    JSON.stringify(params.payload),
    signature,
    signatureValid ? 1 : 0,
    executionMode,
    createdAt,
  );

  const msg: MessageRecord = {
    id,
    taskId: params.taskId,
    subtaskId: params.subtaskId ?? null,
    senderId: params.senderId,
    senderName,
    recipientId: params.recipientId ?? null,
    kind: params.kind,
    summary: params.summary,
    payload: params.payload,
    signature,
    signatureValid,
    executionMode,
    createdAt,
  };

  eventBus.publish('message:created', { message: msg });
  if (params.recipientId && sender) {
    eventBus.publish('network:pulse', {
      taskId: params.taskId,
      fromId: params.senderId,
      toId: params.recipientId,
      kind: params.kind,
      color:
        params.kind === 'security_alert'
          ? 'crimson'
          : params.kind === 'validation'
            ? 'emerald'
            : params.kind === 'handoff'
              ? 'amber'
              : 'cyan',
    });
  }

  return msg;
}

async function updateTaskStatus(
  taskId: string,
  status: TaskStatus,
  progressPct?: number,
  extra?: {
    missionPhase?: MissionPhase;
    paradoxSummary?: string | null;
    finalResult?: Record<string, unknown> | null;
    errorSummary?: string | null;
    completedAt?: string | null;
  },
): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const existing = await db.get<{
    status: TaskStatus;
    progress_pct: number;
    mission_phase: string;
    paradox_summary: string | null;
    final_result_json: string | null;
    error_summary: string | null;
    completed_at: string | null;
  }>(
    'SELECT status, progress_pct, mission_phase, paradox_summary, final_result_json, error_summary, completed_at FROM tasks WHERE id = ?',
    taskId,
  );
  if (!existing) return;
  if (existing.status === 'stopped' && status !== 'stopped') return;

  await db.run(
    `UPDATE tasks
     SET status = ?,
         progress_pct = ?,
         mission_phase = ?,
         paradox_summary = ?,
         final_result_json = ?,
         error_summary = ?,
         completed_at = ?,
         updated_at = ?
     WHERE id = ?${status === 'stopped' ? '' : " AND status <> 'stopped'"}`,
    status,
    progressPct ?? existing.progress_pct,
    extra?.missionPhase || existing.mission_phase || 'collaborating',
    extra && 'paradoxSummary' in extra ? extra.paradoxSummary ?? null : existing.paradox_summary,
    extra && 'finalResult' in extra
      ? extra.finalResult
        ? JSON.stringify(extra.finalResult)
        : null
      : existing.final_result_json,
    extra && 'errorSummary' in extra ? extra.errorSummary ?? null : existing.error_summary,
    extra && 'completedAt' in extra ? extra.completedAt ?? null : existing.completed_at,
    now,
    taskId,
  );
  await emitTaskUpdate(taskId);
}

async function releaseTaskAgents(taskId: string): Promise<void> {
  const db = await getDb();
  const taskRow = await db.get<{ selected_agent_ids_json: string }>(
    'SELECT selected_agent_ids_json FROM tasks WHERE id = ?',
    taskId,
  );
  if (!taskRow) return;
  const agentIds = JSON.parse(taskRow.selected_agent_ids_json) as string[];
  for (const agentId of agentIds) {
    const a = await getAgentById(agentId);
    if (a && !a.isQuarantined && a.currentTaskId === taskId) {
      await setAgentMissionState(agentId, 'available', null, {
        currentStation: a.homeStation,
        workflowState: 'idle',
      });
    }
  }
  const paradox = await getAgentById('agent-paradox');
  if (paradox && paradox.currentTaskId === taskId) {
    await setAgentMissionState('agent-paradox', 'available', null, {
      currentStation: 'paradox-hq',
      workflowState: 'idle',
    });
  }
  await db.run(`UPDATE collaboration_edges SET active = 0 WHERE task_id = ?`, taskId);
}

async function checkPauseOrStop(taskId: string): Promise<'continue' | 'stopped'> {
  const db = await getDb();
  while (true) {
    const row = await db.get<{ status: TaskStatus }>(
      'SELECT status FROM tasks WHERE id = ?',
      taskId,
    );
    if (!row || row.status === 'stopped' || row.status === 'failed') {
      return 'stopped';
    }
    if (row.status === 'paused' || row.status === 'awaiting_approval') {
      await waitForTaskSignal(taskId, config.isServerless ? 450 : 10000);
      continue;
    }
    return 'continue';
  }
}

function deriveQuestMetadata(constraints: TaskConstraints, explicit?: {
  difficulty?: QuestDifficulty;
  requiredClasses?: AgentClass[];
  completionCriteria?: string[];
  estimatedEffort?: string;
  verificationRequirements?: string;
  xpReward?: number;
}) {
  if (constraints.taskTemplate === 'proposal-comparison') {
    const [propA, propB] = constraints.comparisonProposals || ['Proposal Alpha', 'Proposal Beta'];
    const criteriaText = constraints.comparisonCriteria?.join(', ') || 'stated criteria';
    return {
      difficulty: explicit?.difficulty || ('High-Stakes' as QuestDifficulty),
      requiredClasses: explicit?.requiredClasses || (['Scout', 'Analyst', 'Guardian'] as AgentClass[]),
      completionCriteria: explicit?.completionCriteria || [
        `Evaluate ${propA} vs ${propB}`,
        `Score against: ${criteriaText}`,
        `Sum of rubric scores <= 100 pts`,
        'Guardian verifies rubric provenance',
      ],
      estimatedEffort: explicit?.estimatedEffort || '3 Stages • Criterion Audit',
      verificationRequirements:
        explicit?.verificationRequirements || 'Independent rubric arithmetic & provenance certification',
      xpReward: explicit?.xpReward || 105,
    };
  }
  if (constraints.taskTemplate === 'vendor-security-triage') {
    return {
      difficulty: explicit?.difficulty || ('Critical' as QuestDifficulty),
      requiredClasses: explicit?.requiredClasses || (['Architect', 'Engineer', 'Guardian'] as AgentClass[]),
      completionCriteria: explicit?.completionCriteria || [
        `Cover all ${constraints.requiredCategories.length} security domains`,
        `Stay <= $${constraints.maxBudget.toLocaleString()} ceiling`,
        `Preserve >= ${constraints.minContingencyPct}% reserve`,
      ],
      estimatedEffort: explicit?.estimatedEffort || '3 Stages • Critical Audit',
      verificationRequirements:
        explicit?.verificationRequirements || 'Guardian Ed25519 zero-trust verification + digest match',
      xpReward: explicit?.xpReward || 120,
    };
  }
  if (constraints.taskTemplate === 'cloud-cost-optimization') {
    return {
      difficulty: explicit?.difficulty || ('High-Stakes' as QuestDifficulty),
      requiredClasses: explicit?.requiredClasses || (['Scout', 'Analyst', 'Guardian'] as AgentClass[]),
      completionCriteria: explicit?.completionCriteria || [
        `Cover ${constraints.requiredCategories.join(', ')}`,
        `Stay <= $${constraints.maxBudget.toLocaleString()} monthly ceiling`,
        `Maintain >= ${constraints.minContingencyPct}% burst reserve`,
      ],
      estimatedEffort: explicit?.estimatedEffort || '3 Stages • High-Stakes FinOps',
      verificationRequirements:
        explicit?.verificationRequirements || 'Independent cost recomputation + Guardian receipt',
      xpReward: explicit?.xpReward || 90,
    };
  }
  return {
    difficulty: explicit?.difficulty || ('Standard' as QuestDifficulty),
    requiredClasses: explicit?.requiredClasses || (['Scout', 'Analyst', 'Guardian'] as AgentClass[]),
    completionCriteria: explicit?.completionCriteria || [
      `Venue capacity >= ${constraints.minAttendees} attendees`,
      `Total spend <= $${constraints.maxBudget.toLocaleString()} budget cap`,
      `Contingency reserve >= ${constraints.minContingencyPct}%`,
      `All categories (${constraints.requiredCategories.join(', ')}) verified`,
    ],
    estimatedEffort: explicit?.estimatedEffort || '3 Stages • Squad Co-op',
    verificationRequirements:
      explicit?.verificationRequirements || 'Independent Guardian arithmetic & constraint validation',
    xpReward: explicit?.xpReward || 75,
  };
}

export async function createAndLaunchTask(input: {
  title: string;
  objective: string;
  submittedBy?: string;
  difficulty?: QuestDifficulty;
  requiredClasses?: AgentClass[];
  completionCriteria?: string[];
  estimatedEffort?: string;
  verificationRequirements?: string;
  xpReward?: number;
  constraints: TaskConstraints;
  preferredAgentIds?: { research?: string; budgeting?: string; verification?: string };
  stepDelayMs?: number;
  forceBudgetAgentId?: string;
  runAsync?: boolean;
}): Promise<{ task: TaskRecord; subtasks: SubtaskRecord[]; team: AgentDNA[]; promise?: Promise<void> }> {
  const db = await getDb();
  const taskId = `task-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const executionMode = getExecutionModeLabel();
  const meta = deriveQuestMetadata(input.constraints, input);
  const [stage1Class, stage2Class, stage3Class] = meta.requiredClasses;

  // Autonomous capability + class-aware discovery
  const researchPool = [
    ...(await discoverQualifiedAgents({
      agentClass: stage1Class,
      requiredCapability: 'research',
      requiredPermission: 'research:execute',
      allowBusy: true,
    })),
    ...(await discoverQualifiedAgents({
      requiredCapability: 'research',
      requiredPermission: 'research:execute',
      allowBusy: true,
    })),
  ];
  const budgetPool = [
    ...(await discoverQualifiedAgents({
      agentClass: stage2Class,
      requiredCapability: 'budgeting',
      requiredPermission: 'budget:propose',
      allowBusy: true,
      includeSyntheticAdversaries: Boolean(input.forceBudgetAgentId),
    })),
    ...(await discoverQualifiedAgents({
      requiredCapability: 'budgeting',
      requiredPermission: 'budget:propose',
      allowBusy: true,
      includeSyntheticAdversaries: Boolean(input.forceBudgetAgentId),
    })),
  ];
  const verifyPool = await discoverQualifiedAgents({
    agentClass: stage3Class,
    requiredCapability: 'verification',
    requiredPermission: 'validation:certify',
    allowBusy: true,
  });

  const preferredResearch = input.preferredAgentIds?.research
    ? researchPool.find((a) => a.id === input.preferredAgentIds?.research)
    : undefined;
  const researcher = preferredResearch || researchPool[0];

  const preferredBudget = input.preferredAgentIds?.budgeting
    ? budgetPool.find((a) => a.id === input.preferredAgentIds?.budgeting)
    : undefined;
  let budgeter = input.forceBudgetAgentId
    ? (await getAgentById(input.forceBudgetAgentId)) || budgetPool[0]
    : input.constraints.injectFaultScenario
      ? (await getAgentById('agent-mirage-spec')) || budgetPool[0]
      : preferredBudget || budgetPool.find((a) => a.id !== researcher?.id) || budgetPool[0];

  if (budgeter && researcher && budgeter.id === researcher.id && budgetPool.length > 1) {
    budgeter = budgetPool.find((a) => a.id !== researcher.id) || budgeter;
  }

  const preferredVerifier = input.preferredAgentIds?.verification
    ? verifyPool.find((a) => a.id === input.preferredAgentIds?.verification)
    : undefined;
  const verifier =
    preferredVerifier ||
    verifyPool.find((a) => a.id !== researcher?.id && a.id !== budgeter?.id) ||
    verifyPool[0];

  if (!researcher || !budgeter || !verifier) {
    throw new Error(
      'Insufficient qualified non-quarantined agents available to form a 3-agent squad.',
    );
  }

  const team = [researcher, budgeter, verifier];
  const selectedIds = team.map((a) => a.id);

  await db.run(
    `INSERT INTO tasks (
      id, title, objective, submitted_by, status, coordinator_id, mission_phase,
      difficulty, required_classes_json, completion_criteria_json, estimated_effort,
      verification_requirements, xp_reward, constraints_json, selected_agent_ids_json,
      progress_pct, execution_mode, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'forming_team', 'agent-paradox', 'analyzing', ?, ?, ?, ?, ?, ?, ?, ?, 5, ?, ?, ?)`,
    taskId,
    input.title,
    input.objective,
    input.submittedBy || 'Network Commander',
    meta.difficulty,
    JSON.stringify(meta.requiredClasses),
    JSON.stringify(meta.completionCriteria),
    meta.estimatedEffort,
    meta.verificationRequirements,
    meta.xpReward,
    JSON.stringify(input.constraints),
    JSON.stringify(selectedIds),
    executionMode,
    now,
    now,
  );

  const stageSpecs: Array<{
    stage: SubtaskStage;
    title: string;
    missionRole: string;
    requiredClass: AgentClass;
    agent: AgentDNA;
    dependsOn: SubtaskStage[];
    cap: string;
    perm: SubtaskRecord['requiredPermission'];
  }> = [
    {
      stage: 'research',
      title: 'Discover & Filter Compliant Options',
      missionRole: `${stage1Class} Recon Lead`,
      requiredClass: stage1Class,
      agent: researcher,
      dependsOn: [],
      cap: 'research',
      perm: 'research:execute',
    },
    {
      stage: 'budgeting',
      title: 'Optimize Allocation Within Constraints',
      missionRole: `${stage2Class} Strategist`,
      requiredClass: stage2Class,
      agent: budgeter,
      dependsOn: ['research'],
      cap: 'budgeting',
      perm: 'budget:propose',
    },
    {
      stage: 'verification',
      title: 'Independent Audit & Constraint Certification',
      missionRole: `${stage3Class} Auditor`,
      requiredClass: stage3Class,
      agent: verifier,
      dependsOn: ['research', 'budgeting'],
      cap: 'verification',
      perm: 'validation:certify',
    },
  ];

  const subtasks: SubtaskRecord[] = [];
  for (const spec of stageSpecs) {
    const subId = `sub-${taskId.slice(5)}-${spec.stage}`;
    await db.run(
      `INSERT INTO subtasks (
        id, task_id, stage, title, mission_role, required_class, assigned_agent_id,
        previous_agent_id, depends_on_json, required_capability, required_permission,
        status, access_revoked, validation_status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, 'pending', 0, 'pending')`,
      subId,
      taskId,
      spec.stage,
      spec.title,
      spec.missionRole,
      spec.requiredClass,
      spec.agent.id,
      JSON.stringify(spec.dependsOn),
      spec.cap,
      spec.perm,
    );

    if (!spec.agent.isQuarantined) {
      await setAgentMissionState(spec.agent.id, 'busy', taskId, {
        currentStation: spec.agent.homeStation,
        workflowState: 'invited',
      });
    }
    subtasks.push({
      id: subId,
      taskId,
      stage: spec.stage,
      title: spec.title,
      missionRole: spec.missionRole,
      requiredClass: spec.requiredClass,
      assignedAgentId: spec.agent.id,
      previousAgentId: null,
      dependsOn: spec.dependsOn,
      requiredCapability: spec.cap,
      requiredPermission: spec.perm,
      status: 'pending',
      accessRevoked: false,
      inputPayload: null,
      outputPayload: null,
      decisionSummary: null,
      validationStatus: 'pending',
      validationNotes: null,
      startedAt: null,
      completedAt: null,
    });
  }

  await upsertEdge({
    sourceId: researcher.id,
    targetId: budgeter.id,
    taskId,
    taskTitle: input.title,
    active: true,
  });
  await upsertEdge({
    sourceId: budgeter.id,
    targetId: verifier.id,
    taskId,
    taskTitle: input.title,
    active: true,
  });
  await upsertEdge({
    sourceId: verifier.id,
    targetId: researcher.id,
    taskId,
    taskTitle: input.title,
    active: true,
  });

  await appendAuditLog({
    actorId: `human:${input.submittedBy || 'Network Commander'}`,
    eventType: 'TASK_CREATED',
    targetId: taskId,
    summary: `Launched ${meta.difficulty} quest "${input.title}" (+${meta.xpReward} XP pool); squad [${team.map((a) => `${a.name}(${a.agentClass})`).join(', ')}]`,
    payload: {
      difficulty: meta.difficulty,
      xpReward: meta.xpReward,
      constraints: input.constraints,
      team: team.map((a) => ({
        id: a.id,
        name: a.name,
        agentClass: a.agentClass,
        rank: a.rank,
        reputation: a.reputation,
      })),
    },
  });

  const paradoxAgent = await getAgentById('agent-paradox');
  if (paradoxAgent && !paradoxAgent.isQuarantined) {
    await setAgentMissionState('agent-paradox', 'busy', taskId, {
      currentStation: 'paradox-hq',
      workflowState: 'analyzing',
    });
  }

  await postSignedAgentMessage({
    taskId,
    senderId: paradoxAgent ? paradoxAgent.id : researcher.id,
    recipientId: researcher.id,
    kind: 'delegation',
    summary: `Paradox analyzed mission "${input.title}" and issued signed invitations to ${researcher.name}, ${budgeter.name}, and ${verifier.name}.`,
    payload: {
      coordinator: 'Paradox',
      team: team.map((a) => ({
        id: a.id,
        name: a.name,
        agentClass: a.agentClass,
        rank: a.rank,
        trust: a.reputation,
      })),
      constraints: input.constraints,
    },
  });

  const detail = (await getTaskById(taskId))!;
  eventBus.publish('task:created', detail);

  const delayMs = input.stepDelayMs ?? (config.isServerless ? 120 : 650);
  const runPromise = executeTaskWorkflow(taskId, delayMs).catch(async (err) => {
    console.error(`[Orchestrator] Task ${taskId} failed:`, err);
    await updateTaskStatus(taskId, 'failed', undefined, { errorSummary: (err as Error).message });
    await releaseTaskAgents(taskId);
  });

  if (input.runAsync === false) {
    return { task: detail.task, subtasks: detail.subtasks, team, promise: runPromise };
  }
  if (config.isServerless) {
    waitUntil(runPromise);
  }
  return { task: detail.task, subtasks: detail.subtasks, team };
}

async function getSecondaryValidatorId(primaryVerifierId: string): Promise<string> {
  const peers = await discoverQualifiedAgents({
    requiredCapability: 'verification',
    requiredPermission: 'validation:certify',
    excludeAgentIds: [primaryVerifierId],
    allowBusy: true,
  });
  return peers[0]?.id || 'agent-aegis-audit';
}

async function replaceSubtaskAgent(params: {
  taskId: string;
  taskTitle: string;
  subtask: SubtaskRecord;
  faultyAgent: AgentDNA;
  reason: string;
  scopedContext: Record<string, unknown>;
  quarantineFaulty: boolean;
  reputationPenalty: number;
}): Promise<AgentDNA | null> {
  const db = await getDb();

  await db.run(
    `UPDATE subtasks
     SET status = 'failed_validation',
         access_revoked = 1
     WHERE id = ?`,
    params.subtask.id,
  );

  await recordSecurityEvent({
    eventType: 'AGENT_ACCESS_REVOKED',
    severity: 'critical',
    agentId: params.faultyAgent.id,
    taskId: params.taskId,
    subtaskId: params.subtask.id,
    controlTriggered: 'Automated Task Access Revocation',
    outcome: 'quarantined',
    description: `Revoked ${params.faultyAgent.name}'s access to subtask "${params.subtask.title}": ${params.reason}`,
    evidence: { subtaskId: params.subtask.id, stage: params.subtask.stage },
  });

  if (params.reputationPenalty < 0) {
    await adjustAgentReputation({
      agentId: params.faultyAgent.id,
      delta: params.reputationPenalty,
      reason: `Subtask validation failure on ${params.subtask.stage}`,
      evidenceSummary: params.reason,
      taskId: params.taskId,
    });
  }
  await incrementAgentTaskCounter(params.faultyAgent.id, false);

  if (params.quarantineFaulty && !params.faultyAgent.isQuarantined) {
    await quarantineAgent({
      agentId: params.faultyAgent.id,
      reason: params.reason,
      actorId: 'system:immune-orchestrator',
      taskId: params.taskId,
      subtaskId: params.subtask.id,
    });
  }

  const candidates = await discoverQualifiedAgents({
    requiredCapability: params.subtask.requiredCapability,
    requiredPermission: params.subtask.requiredPermission,
    excludeAgentIds: [params.faultyAgent.id],
    allowBusy: true,
    includeSyntheticAdversaries: false,
  });

  const replacement = candidates[0];
  if (!replacement) {
    return null;
  }

  await db.run(
    `UPDATE subtasks
     SET previous_agent_id = ?,
         assigned_agent_id = ?,
         status = 'running',
         access_revoked = 0,
         input_payload_json = ?,
         validation_status = 'pending',
         validation_notes = NULL
     WHERE id = ?`,
    params.faultyAgent.id,
    replacement.id,
    JSON.stringify(params.scopedContext),
    params.subtask.id,
  );

  const taskRow = await db.get<{ selected_agent_ids_json: string }>(
    'SELECT selected_agent_ids_json FROM tasks WHERE id = ?',
    params.taskId,
  );
  if (taskRow) {
    const ids = JSON.parse(taskRow.selected_agent_ids_json) as string[];
    if (!ids.includes(replacement.id)) {
      ids.push(replacement.id);
      await db.run(
        'UPDATE tasks SET selected_agent_ids_json = ? WHERE id = ?',
        JSON.stringify(ids),
        params.taskId,
      );
    }
  }

  await setAgentMissionState(replacement.id, 'busy', params.taskId, {
    currentStation: 'paradox-hq',
    workflowState: 'working',
  });

  await db.run(
    `UPDATE collaboration_edges SET blocked = 1, active = 0 WHERE task_id = ? AND (source_id = ? OR target_id = ?)`,
    params.taskId,
    params.faultyAgent.id,
    params.faultyAgent.id,
  );

  const allSubs = await db.all<{ stage: string; assigned_agent_id: string | null }>(
    'SELECT stage, assigned_agent_id FROM subtasks WHERE task_id = ?',
    params.taskId,
  );
  for (const s of allSubs) {
    if (
      s.assigned_agent_id &&
      s.assigned_agent_id !== replacement.id &&
      s.assigned_agent_id !== params.faultyAgent.id
    ) {
      await upsertEdge({
        sourceId: replacement.id,
        targetId: s.assigned_agent_id,
        taskId: params.taskId,
        taskTitle: params.taskTitle,
        active: true,
      });
    }
  }

  const sec = await recordSecurityEvent({
    eventType: 'AGENT_REPLACED',
    severity: 'warning',
    agentId: params.faultyAgent.id,
    targetAgentId: replacement.id,
    taskId: params.taskId,
    subtaskId: params.subtask.id,
    controlTriggered: 'Automatic Agent Replacement & Scoped Handoff',
    outcome: 'replaced',
    description: `Replaced ${params.faultyAgent.name} with ${replacement.name} (${replacement.agentClass}, Trust ${replacement.reputation}) on stage "${params.subtask.stage}". Transferred authorized context only.`,
    evidence: {
      faultyAgentId: params.faultyAgent.id,
      replacementAgentId: replacement.id,
      reason: params.reason,
      transferredContextKeys: Object.keys(params.scopedContext),
      excludedFields: ['privateKeyPem', 'apiToken', 'faultyOutputPayload', 'unrelatedTasks'],
    },
  });

  await postSignedAgentMessage({
    taskId: params.taskId,
    subtaskId: params.subtask.id,
    senderId: replacement.id,
    recipientId: null,
    kind: 'handoff',
    summary: `Squad reinforcement: ${replacement.name} (${replacement.agentClass}) replaced ${params.faultyAgent.name} on "${params.subtask.title}" with scoped context [${Object.keys(params.scopedContext).join(', ')}].`,
    payload: {
      securityEventId: sec.id,
      replacedAgent: params.faultyAgent.name,
      newAgent: replacement.name,
      reason: params.reason,
      authorizedContextTransferred: Object.keys(params.scopedContext),
    },
  });

  eventBus.publish('agent:replaced', {
    taskId: params.taskId,
    subtaskId: params.subtask.id,
    fromAgent: params.faultyAgent,
    toAgent: replacement,
    reason: params.reason,
  });

  await emitTaskUpdate(params.taskId);
  return replacement;
}

async function executeTaskWorkflow(taskId: string, stepDelayMs: number): Promise<void> {
  const db = await getDb();
  await updateTaskStatus(taskId, 'running', 10, { missionPhase: 'analyzing' });
  eventBus.publish('paradox:state', { taskId, phase: 'analyzing', workflowState: 'analyzing' });
  await sleep(stepDelayMs);

  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  let detail = (await getTaskById(taskId))!;
  const { task } = detail;
  const constraints = task.constraints;
  const xpPerStage = Math.max(15, Math.round(task.xpReward / 3));

  // Paradox moves into discovering & summoning specialists through teleport portals into HQ
  if (await getAgentById('agent-paradox')) {
    await setAgentMissionState('agent-paradox', 'busy', taskId, {
      currentStation: 'paradox-hq',
      workflowState: 'searching',
    });
  }
  await updateTaskStatus(taskId, 'running', 18, { missionPhase: 'summoning' });
  eventBus.publish('paradox:state', { taskId, phase: 'summoning', workflowState: 'searching' });

  for (const sub of detail.subtasks) {
    if (sub.assignedAgentId) {
      const sp = await getAgentById(sub.assignedAgentId);
      if (sp && !sp.isQuarantined) {
        await setAgentMissionState(sp.id, 'busy', taskId, {
          currentStation: 'paradox-hq',
          workflowState: 'working',
        });
      }
    }
  }
  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }
  await updateTaskStatus(taskId, 'running', 24, { missionPhase: 'collaborating' });

  // ---------------- STAGE 1: RESEARCH / SCOUTING ----------------
  const researchSub = detail.subtasks.find((s) => s.stage === 'research')!;
  let researchAgent = (await getAgentById(researchSub.assignedAgentId!))!;

  if (researchAgent.isQuarantined || researchSub.accessRevoked) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: researchSub,
      faultyAgent: researchAgent,
      reason:
        researchAgent.quarantineReason || 'Agent unavailable / quarantined prior to research start',
      scopedContext: { objective: task.objective, constraints },
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 15, { errorSummary: 'No replacement scout available.' });
      await releaseTaskAgents(taskId);
      return;
    }
    researchAgent = replacement;
  }

  const permCheck1 = await authorizeAgentAction({
    claimedAgentId: researchAgent.id,
    requiredPermission: 'research:execute',
    taskId,
    subtaskId: researchSub.id,
  });
  if (!permCheck1.authorized) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: researchSub,
      faultyAgent: researchAgent,
      reason: permCheck1.reason || 'Permission check failed',
      scopedContext: { objective: task.objective, constraints },
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 15, { errorSummary: permCheck1.reason });
      await releaseTaskAgents(taskId);
      return;
    }
    researchAgent = replacement;
  }

  await db.run(
    `UPDATE subtasks SET status = 'running', input_payload_json = ?, started_at = ? WHERE id = ?`,
    JSON.stringify({ objective: task.objective, constraints }),
    new Date().toISOString(),
    researchSub.id,
  );
  await updateTaskStatus(taskId, 'running', 25);

  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  const latestResearchAgent = (await getAgentById(researchAgent.id))!;
  if (latestResearchAgent.isQuarantined) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: researchSub,
      faultyAgent: latestResearchAgent,
      reason: latestResearchAgent.quarantineReason || 'Agent quarantined mid-execution',
      scopedContext: { objective: task.objective, constraints },
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 28, {
        errorSummary: 'No replacement researcher available after quarantine.',
      });
      await releaseTaskAgents(taskId);
      return;
    }
    researchAgent = replacement;
  }

  const researchOutput: ResearchOutput = await runResearchAgentStep(task.objective, constraints);
  const researchValidation = validateResearchOutput(researchOutput, constraints);
  const verifierSubInitial = detail.subtasks.find((s) => s.stage === 'verification')!;
  const verifierIdInitial = verifierSubInitial.assignedAgentId || 'agent-sentinel-verify';

  await db.run(
    `UPDATE subtasks
     SET status = ?,
         output_payload_json = ?,
         decision_summary = ?,
         validation_status = ?,
         validation_notes = ?,
         completed_at = ?
     WHERE id = ?`,
    researchValidation.passed ? 'completed' : 'failed_validation',
    JSON.stringify(researchOutput),
    researchOutput.researchSummary,
    researchValidation.passed ? 'passed' : 'failed',
    researchValidation.summary,
    new Date().toISOString(),
    researchSub.id,
  );

  await postSignedAgentMessage({
    taskId,
    subtaskId: researchSub.id,
    senderId: researchAgent.id,
    recipientId: detail.subtasks.find((s) => s.stage === 'budgeting')?.assignedAgentId,
    kind: 'proposal',
    summary: researchOutput.researchSummary,
    payload: researchOutput as unknown as Record<string, unknown>,
    executionMode: researchOutput.executionMode,
  });

  if (researchValidation.passed) {
    await incrementAgentTaskCounter(researchAgent.id, true);
    await submitWorkReceipt({
      agentId: researchAgent.id,
      taskId,
      subtaskId: researchSub.id,
      issuerId:
        verifierIdInitial === researchAgent.id
          ? await getSecondaryValidatorId(researchAgent.id)
          : verifierIdInitial,
      outputHash: hashOutput(researchOutput),
      validationResult: 'passed',
      summary: `Validated discovery catalog (${researchOutput.options.length} compliant options)`,
      scoreDelta: 2.5,
      xpAwarded: xpPerStage,
      autoSignAsIssuer: true,
    });
  } else {
    await updateTaskStatus(taskId, 'failed', 30, { errorSummary: researchValidation.summary });
    await releaseTaskAgents(taskId);
    return;
  }

  await updateTaskStatus(taskId, 'running', 45);
  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  // ---------------- STAGE 2: BUDGETING / ANALYSIS ----------------
  detail = (await getTaskById(taskId))!;
  const budgetSub = detail.subtasks.find((s) => s.stage === 'budgeting')!;
  let budgetAgent = (await getAgentById(budgetSub.assignedAgentId!))!;
  const scopedBudgetInput = {
    objective: task.objective,
    constraints,
    vettedOptions: researchOutput.options,
  };

  if (budgetAgent.isQuarantined || budgetSub.accessRevoked) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: budgetSub,
      faultyAgent: budgetAgent,
      reason: budgetAgent.quarantineReason || 'Agent quarantined before analysis stage',
      scopedContext: scopedBudgetInput,
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 45, {
        errorSummary: 'No qualified replacement analyst available.',
      });
      await releaseTaskAgents(taskId);
      return;
    }
    budgetAgent = replacement;
  }

  await db.run(
    `UPDATE subtasks SET status = 'running', input_payload_json = ?, started_at = ? WHERE id = ?`,
    JSON.stringify(scopedBudgetInput),
    new Date().toISOString(),
    budgetSub.id,
  );
  await updateTaskStatus(taskId, 'running', 55);

  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  const latestBudgetAgent = (await getAgentById(budgetAgent.id))!;
  if (latestBudgetAgent.isQuarantined) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: budgetSub,
      faultyAgent: latestBudgetAgent,
      reason: latestBudgetAgent.quarantineReason || 'Agent quarantined mid-step',
      scopedContext: scopedBudgetInput,
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 56, {
        errorSummary: 'No replacement analyst available after quarantine.',
      });
      await releaseTaskAgents(taskId);
      return;
    }
    budgetAgent = replacement;
  }

  const injectBadWork = Boolean(
    constraints.injectFaultScenario || budgetAgent.id === 'agent-mirage-spec',
  );
  let budgetOutput: BudgetOutput = await runBudgetAgentStep(
    task.objective,
    constraints,
    researchOutput,
    injectBadWork,
  );
  let budgetValidation = validateBudgetOutput(budgetOutput, constraints, researchOutput);

  await postSignedAgentMessage({
    taskId,
    subtaskId: budgetSub.id,
    senderId: budgetAgent.id,
    recipientId: verifierIdInitial,
    kind: 'proposal',
    summary: budgetOutput.rationale,
    payload: budgetOutput as unknown as Record<string, unknown>,
    executionMode: budgetOutput.executionMode,
  });

  if (!budgetValidation.passed) {
    const secFail = await recordSecurityEvent({
      eventType: 'VALIDATION_FAILED',
      severity: 'critical',
      agentId: budgetAgent.id,
      targetAgentId: verifierIdInitial,
      taskId,
      subtaskId: budgetSub.id,
      controlTriggered: 'Independent Budget & Constraint Validator',
      outcome: 'blocked',
      description: `${budgetAgent.name} submitted invalid/unverified allocation: ${budgetValidation.violations.join(' | ')}`,
      evidence: {
        violations: budgetValidation.violations,
        metrics: budgetValidation.metrics,
      },
      reputationDelta: -18,
    });

    await evaluateAndUnlockAchievements({
      agentId: verifierIdInitial,
      taskId,
      securityEventId: secFail.id,
    });

    await postSignedAgentMessage({
      taskId,
      subtaskId: budgetSub.id,
      senderId: verifierIdInitial,
      recipientId: budgetAgent.id,
      kind: 'security_alert',
      summary: `Guardian rejected ${budgetAgent.name}'s submission: ${budgetValidation.violations[0]}`,
      payload: {
        violations: budgetValidation.violations,
        metrics: budgetValidation.metrics,
      },
    });

    await sleep(stepDelayMs);

    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: budgetSub,
      faultyAgent: budgetAgent,
      reason: budgetValidation.violations.join(' '),
      scopedContext: scopedBudgetInput,
      quarantineFaulty: true,
      reputationPenalty: -18,
    });

    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 58, {
        errorSummary: 'Bad work detected and no backup analyst was available.',
      });
      await releaseTaskAgents(taskId);
      return;
    }

    budgetAgent = replacement;
    await sleep(stepDelayMs);
    if ((await checkPauseOrStop(taskId)) === 'stopped') {
      await releaseTaskAgents(taskId);
      return;
    }

    budgetOutput = await runBudgetAgentStep(task.objective, constraints, researchOutput, false);
    budgetValidation = validateBudgetOutput(budgetOutput, constraints, researchOutput);

    await postSignedAgentMessage({
      taskId,
      subtaskId: budgetSub.id,
      senderId: budgetAgent.id,
      recipientId: verifierIdInitial,
      kind: 'proposal',
      summary: `[Recovery Allocation] ${budgetOutput.rationale}`,
      payload: budgetOutput as unknown as Record<string, unknown>,
      executionMode: budgetOutput.executionMode,
    });
  }

  await db.run(
    `UPDATE subtasks
     SET status = ?,
         output_payload_json = ?,
         decision_summary = ?,
         validation_status = ?,
         validation_notes = ?,
         completed_at = ?
     WHERE id = ?`,
    budgetValidation.passed ? 'completed' : 'failed_validation',
    JSON.stringify(budgetOutput),
    budgetOutput.rationale,
    budgetValidation.passed ? 'passed' : 'failed',
    budgetValidation.summary,
    new Date().toISOString(),
    budgetSub.id,
  );

  if (!budgetValidation.passed) {
    await updateTaskStatus(taskId, 'failed', 62, { errorSummary: budgetValidation.summary });
    await releaseTaskAgents(taskId);
    return;
  }

  await incrementAgentTaskCounter(budgetAgent.id, true);
  await submitWorkReceipt({
    agentId: budgetAgent.id,
    taskId,
    subtaskId: budgetSub.id,
    issuerId:
      verifierIdInitial === budgetAgent.id
        ? await getSecondaryValidatorId(budgetAgent.id)
        : verifierIdInitial,
    outputHash: hashOutput(budgetOutput),
    validationResult: 'passed',
    summary: `Verified allocation totaling $${budgetOutput.reportedTotal} (${budgetOutput.contingencyPct}% contingency)`,
    scoreDelta: 3.0,
    xpAwarded: xpPerStage,
    autoSignAsIssuer: true,
  });

  if (constraints.requireHumanApproval) {
    const approvalId = `apr-${crypto.randomUUID().slice(0, 10)}`;
    const nowApr = new Date().toISOString();
    await db.run(
      `INSERT INTO approval_requests (
        id, task_id, subtask_id, requested_by_agent_id, action_type, summary, details_json, status, created_at
      ) VALUES (?, ?, ?, ?, 'BUDGET_COMMITMENT_APPROVAL', ?, ?, 'pending', ?)`,
      approvalId,
      taskId,
      budgetSub.id,
      budgetAgent.id,
      `Approve $${budgetOutput.reportedTotal.toLocaleString()} allocation (${budgetOutput.contingencyPct}% reserve) before Guardian certification`,
      JSON.stringify({
        reportedTotal: budgetOutput.reportedTotal,
        maxBudget: constraints.maxBudget,
        contingencyReserve: budgetOutput.contingencyReserve,
        selectedItems: budgetOutput.selectedItems,
      }),
      nowApr,
    );

    await recordSecurityEvent({
      eventType: 'HUMAN_APPROVAL_REQUESTED',
      severity: 'info',
      agentId: budgetAgent.id,
      taskId,
      subtaskId: budgetSub.id,
      controlTriggered: 'Network Commander Commitment Gate',
      outcome: 'enforced',
      description: `Execution paused awaiting Commander sign-off on $${budgetOutput.reportedTotal.toLocaleString()} allocation`,
      evidence: { approvalId },
    });

    await updateTaskStatus(taskId, 'awaiting_approval', 70);
    eventBus.publish('approval:requested', {
      approvalId,
      taskId,
      summary: `Approve $${budgetOutput.reportedTotal.toLocaleString()} allocation`,
    });

    if ((await checkPauseOrStop(taskId)) === 'stopped') {
      await releaseTaskAgents(taskId);
      return;
    }
  }

  await updateTaskStatus(taskId, 'running', 78, { missionPhase: 'verifying' });
  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  // ---------------- STAGE 3: GUARDIAN VERIFICATION ----------------
  detail = (await getTaskById(taskId))!;
  const verifySub = detail.subtasks.find((s) => s.stage === 'verification')!;
  let verifyAgent = (await getAgentById(verifySub.assignedAgentId!))!;
  if (!verifyAgent.isQuarantined) {
    await setAgentMissionState(verifyAgent.id, 'busy', taskId, {
      currentStation: 'paradox-hq',
      workflowState: 'verifying',
    });
  }

  if (verifyAgent.isQuarantined || verifySub.accessRevoked) {
    const replacement = await replaceSubtaskAgent({
      taskId,
      taskTitle: task.title,
      subtask: verifySub,
      faultyAgent: verifyAgent,
      reason: verifyAgent.quarantineReason || 'Guardian quarantined prior to audit stage',
      scopedContext: { objective: task.objective, constraints, researchOutput, budgetOutput },
      quarantineFaulty: false,
      reputationPenalty: 0,
    });
    if (!replacement) {
      await updateTaskStatus(taskId, 'failed', 80, { errorSummary: 'No backup Guardian available.' });
      await releaseTaskAgents(taskId);
      return;
    }
    verifyAgent = replacement;
  }

  await db.run(
    `UPDATE subtasks SET status = 'running', input_payload_json = ?, started_at = ? WHERE id = ?`,
    JSON.stringify({ researchCount: researchOutput.options.length, budgetOutput }),
    new Date().toISOString(),
    verifySub.id,
  );

  await sleep(stepDelayMs);
  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  const verifyOutput: VerificationOutput = await runVerificationAgentStep(
    constraints,
    researchOutput,
    budgetOutput,
  );
  const verifyValidation = validateVerificationOutput(verifyOutput, budgetOutput, constraints);

  await db.run(
    `UPDATE subtasks
     SET status = ?,
         output_payload_json = ?,
         decision_summary = ?,
         validation_status = ?,
         validation_notes = ?,
         completed_at = ?
     WHERE id = ?`,
    verifyValidation.passed ? 'completed' : 'failed_validation',
    JSON.stringify(verifyOutput),
    verifyOutput.verificationNotes,
    verifyValidation.passed ? 'passed' : 'failed',
    verifyValidation.summary,
    new Date().toISOString(),
    verifySub.id,
  );

  await postSignedAgentMessage({
    taskId,
    subtaskId: verifySub.id,
    senderId: verifyAgent.id,
    recipientId: researchAgent.id,
    kind: 'validation',
    summary: verifyOutput.verificationNotes,
    payload: verifyOutput as unknown as Record<string, unknown>,
    executionMode: verifyOutput.executionMode,
  });

  if (!verifyValidation.passed) {
    await updateTaskStatus(taskId, 'failed', 88, { errorSummary: verifyValidation.summary });
    await releaseTaskAgents(taskId);
    return;
  }

  await incrementAgentTaskCounter(verifyAgent.id, true);
  const peerIssuerId = await getSecondaryValidatorId(verifyAgent.id);
  await submitWorkReceipt({
    agentId: verifyAgent.id,
    taskId,
    subtaskId: verifySub.id,
    issuerId: peerIssuerId,
    outputHash: hashOutput(verifyOutput),
    validationResult: 'passed',
    summary: `Certified ${verifyOutput.constraintsChecked.length} constraint rules with zero arithmetic error`,
    scoreDelta: 2.0,
    xpAwarded: xpPerStage,
    autoSignAsIssuer: true,
  });

  // ---------------- FINAL COMBINED SYNTHESIS ----------------
  const isComparison = constraints.taskTemplate === 'proposal-comparison';
  const [cmpA, cmpB] = constraints.comparisonProposals || [
    'Proposal Alpha (Modular Open-Mesh)',
    'Proposal Beta (Hardened Zero-Trust Core)',
  ];
  const cmpCriteria = constraints.comparisonCriteria?.join(', ') || 'stated criteria';

  const finalResult: Record<string, unknown> = {
    resultType: isComparison ? 'comparison' : 'budget',
    title: task.title,
    objective: task.objective,
    difficulty: task.difficulty,
    xpRewardTotal: xpPerStage * 3,
    certified: true,
    executionMode: verifyOutput.executionMode,
    teamUsed: [
      {
        stage: 'research',
        agentId: researchAgent.id,
        agentName: researchAgent.name,
        agentClass: researchAgent.agentClass,
        xpEarned: xpPerStage,
      },
      {
        stage: 'budgeting',
        agentId: budgetAgent.id,
        agentName: budgetAgent.name,
        agentClass: budgetAgent.agentClass,
        xpEarned: xpPerStage,
      },
      {
        stage: 'verification',
        agentId: verifyAgent.id,
        agentName: verifyAgent.name,
        agentClass: verifyAgent.agentClass,
        xpEarned: xpPerStage,
      },
    ],
    totalAllocated: verifyOutput.auditedTotal,
    maxBudget: constraints.maxBudget,
    contingencyReserve: verifyOutput.contingencyReserve,
    utilizationPct: verifyOutput.budgetUtilizationPct,
    lineItems: budgetOutput.selectedItems,
    constraintsChecked: verifyOutput.constraintsChecked,
    conclusion: verifyOutput.verificationNotes,
    ...(isComparison
      ? {
          winningProposalName: cmpB,
          runnerUpName: cmpA,
          winnerScore: verifyOutput.auditedTotal,
          runnerUpScore: budgetOutput.contingencyPct,
          criterionLabel: cmpCriteria,
        }
      : {}),
  };

  const paradoxSummary = isComparison
    ? `Paradox coordinated ${researchAgent.name} (${researchAgent.agentClass}), ${budgetAgent.name} (${budgetAgent.agentClass}), and Guardian ${verifyAgent.name} inside HQ. Comparison evaluated "${cmpA}" vs "${cmpB}" against [${cmpCriteria}]; certified winner "${cmpB}" scored ${verifyOutput.auditedTotal}/100 (runner-up ${budgetOutput.contingencyPct}/100).`
    : `Paradox coordinated ${researchAgent.name} (${researchAgent.agentClass}), ${budgetAgent.name} (${budgetAgent.agentClass}), and Guardian ${verifyAgent.name} inside HQ. Approved $${verifyOutput.auditedTotal.toLocaleString()} out of $${constraints.maxBudget.toLocaleString()} ($${verifyOutput.contingencyReserve.toLocaleString()} reserve) across ${budgetOutput.selectedItems.length} verified items.`;

  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  await postSignedAgentMessage({
    taskId,
    senderId: (await getAgentById('agent-paradox')) ? 'agent-paradox' : verifyAgent.id,
    recipientId: null,
    kind: 'final_synthesis',
    summary: paradoxSummary,
    payload: finalResult,
    executionMode: verifyOutput.executionMode,
  });

  if ((await checkPauseOrStop(taskId)) === 'stopped') {
    await releaseTaskAgents(taskId);
    return;
  }

  const completedAt = new Date().toISOString();
  await updateTaskStatus(taskId, 'completed', 100, {
    missionPhase: 'completed',
    paradoxSummary,
    finalResult,
    completedAt,
  });

  await appendAuditLog({
    actorId: verifyAgent.id,
    eventType: 'TASK_COMPLETED',
    targetId: taskId,
    summary: isComparison
      ? `Completed proposal comparison "${task.title}" with 3-agent verified consensus (${verifyOutput.auditedTotal}/100)`
      : `Completed "${task.title}" with 3-agent verified consensus ($${verifyOutput.auditedTotal}/${constraints.maxBudget})`,
    payload: {
      team: [researchAgent.id, budgetAgent.id, verifyAgent.id],
      totalAllocated: verifyOutput.auditedTotal,
      xpAwardedTotal: xpPerStage * 3,
    },
    timestamp: completedAt,
  });

  await releaseTaskAgents(taskId);
  if (eventBus.listenerCount('event') > 0) {
    const finalDetail = await getTaskById(taskId);
    if (finalDetail) {
      eventBus.publish('task:completed', finalDetail);
    }
  }
}

export async function pauseTask(taskId: string, supervisorName: string): Promise<TaskRecord> {
  const detail = await getTaskById(taskId);
  if (!detail) throw new Error(`Task ${taskId} not found`);
  if (!['running', 'forming_team', 'awaiting_approval'].includes(detail.task.status)) {
    throw new Error(`Cannot pause task in status ${detail.task.status}`);
  }

  await updateTaskStatus(taskId, 'paused');
  await postSignedAgentMessage({
    taskId,
    senderId: `human:${supervisorName}`,
    kind: 'human_control',
    summary: `Network Commander (${supervisorName}) PAUSED mission execution.`,
    payload: { action: 'pause', supervisorName },
  });
  await recordSecurityEvent({
    eventType: 'HUMAN_CONTROL_ENFORCED',
    severity: 'info',
    taskId,
    controlTriggered: 'Network Commander Mission Pause',
    outcome: 'enforced',
    description: `Commander ${supervisorName} paused mission "${detail.task.title}"`,
    actorId: `human:${supervisorName}`,
  });
  return (await getTaskById(taskId))!.task;
}

export async function resumeTask(taskId: string, supervisorName: string): Promise<TaskRecord> {
  const detail = await getTaskById(taskId);
  if (!detail) throw new Error(`Task ${taskId} not found`);
  if (detail.task.status !== 'paused') {
    throw new Error(`Task ${taskId} is not paused (current status: ${detail.task.status})`);
  }

  await updateTaskStatus(taskId, 'running');
  await postSignedAgentMessage({
    taskId,
    senderId: `human:${supervisorName}`,
    kind: 'human_control',
    summary: `Network Commander (${supervisorName}) RESUMED mission execution.`,
    payload: { action: 'resume', supervisorName },
  });
  notifyTaskWaiters(taskId);
  return (await getTaskById(taskId))!.task;
}

export async function stopTask(
  taskId: string,
  supervisorName: string,
  reason = 'Terminated by Network Commander',
): Promise<TaskRecord> {
  const db = await getDb();
  const detail = await getTaskById(taskId);
  if (!detail) throw new Error(`Task ${taskId} not found`);
  if (['completed', 'stopped', 'failed'].includes(detail.task.status)) {
    throw new Error(`Task ${taskId} is already finalized (${detail.task.status})`);
  }

  await db.run(
    `UPDATE subtasks SET status = 'cancelled', access_revoked = 1 WHERE task_id = ? AND status IN ('pending', 'running')`,
    taskId,
  );

  await updateTaskStatus(taskId, 'stopped', detail.task.progressPct, {
    errorSummary: reason,
    completedAt: new Date().toISOString(),
  });

  await postSignedAgentMessage({
    taskId,
    senderId: `human:${supervisorName}`,
    kind: 'human_control',
    summary: `Network Commander (${supervisorName}) issued EMERGENCY STOP: ${reason}`,
    payload: { action: 'stop', reason, supervisorName },
  });

  await recordSecurityEvent({
    eventType: 'HUMAN_CONTROL_ENFORCED',
    severity: 'warning',
    taskId,
    controlTriggered: 'Network Commander Emergency Stop',
    outcome: 'enforced',
    description: `Commander ${supervisorName} terminated mission "${detail.task.title}": ${reason}`,
    actorId: `human:${supervisorName}`,
  });

  await releaseTaskAgents(taskId);
  notifyTaskWaiters(taskId);
  eventBus.publish('task:stopped', { taskId, reason, supervisorName });
  return (await getTaskById(taskId))!.task;
}

export async function decideApproval(
  approvalId: string,
  decision: 'approved' | 'rejected',
  supervisorName: string,
  note?: string,
): Promise<ApprovalRequest> {
  const db = await getDb();
  const row = await db.get<{
    id: string;
    task_id: string;
    subtask_id: string;
    requested_by_agent_id: string;
    action_type: string;
    summary: string;
    details_json: string;
    status: string;
  }>('SELECT * FROM approval_requests WHERE id = ?', approvalId);
  if (!row) throw new Error(`Approval request ${approvalId} not found`);
  if (row.status !== 'pending') {
    throw new Error(`Approval ${approvalId} has already been ${row.status}`);
  }

  const now = new Date().toISOString();
  await db.run(
    `UPDATE approval_requests
     SET status = ?, decided_by = ?, decision_note = ?, decided_at = ?
     WHERE id = ?`,
    decision,
    supervisorName,
    note || null,
    now,
    approvalId,
  );

  await appendAuditLog({
    actorId: `human:${supervisorName}`,
    eventType: decision === 'approved' ? 'HUMAN_APPROVAL_GRANTED' : 'HUMAN_APPROVAL_REJECTED',
    targetId: row.task_id,
    summary: `Commander ${supervisorName} ${decision} ${row.action_type} for mission ${row.task_id}`,
    payload: { approvalId, decision, note: note || null },
    timestamp: now,
  });

  await postSignedAgentMessage({
    taskId: row.task_id,
    subtaskId: row.subtask_id,
    senderId: `human:${supervisorName}`,
    kind: 'human_control',
    summary: `Commander ${supervisorName} ${decision.toUpperCase()} mission commitment${note ? `: ${note}` : '.'}`,
    payload: { approvalId, decision, note: note || null },
  });

  if (decision === 'approved') {
    await updateTaskStatus(row.task_id, 'running');
    notifyTaskWaiters(row.task_id);
  } else {
    await stopTask(row.task_id, supervisorName, note || 'Rejected during Commander approval gate');
  }

  const updated = (await listApprovalRequests()).find((a) => a.id === approvalId)!;
  eventBus.publish('approval:decided', { approval: updated });
  return updated;
}
