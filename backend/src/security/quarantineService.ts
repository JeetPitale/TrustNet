import { getDb } from '../db/database.js';
import { appendAuditLog } from '../audit/auditService.js';
import { getAgentById } from '../identity/identityService.js';
import {
  blockAgentCollaborationEdges,
  recordSecurityEvent,
  unblockAgentCollaborationEdges,
} from '../security/securityService.js';
import { eventBus } from '../events/eventBus.js';
import type { AgentDNA } from '../types/domain.js';

export async function quarantineAgent(params: {
  agentId: string;
  reason: string;
  actorId: string;
  taskId?: string | null;
  subtaskId?: string | null;
}): Promise<AgentDNA> {
  const db = await getDb();
  const agent = await getAgentById(params.agentId);
  if (!agent) {
    throw new Error(`Agent ${params.agentId} not found`);
  }

  const now = new Date().toISOString();
  await db.run(
    `UPDATE agents
     SET is_quarantined = 1,
         quarantine_reason = ?,
         availability = 'quarantined',
         current_task_id = NULL,
         current_district = 'arena',
         current_station = 'security-lab',
         workflow_state = 'quarantined',
         updated_at = ?
     WHERE id = ?`,
    params.reason,
    now,
    params.agentId,
  );

  // Revoke active subtask access for this agent
  await db.run(
    `UPDATE subtasks
     SET access_revoked = 1
     WHERE assigned_agent_id = ? AND status IN ('pending', 'running')`,
    params.agentId,
  );

  await blockAgentCollaborationEdges(params.agentId);

  await recordSecurityEvent({
    eventType: 'AGENT_QUARANTINED',
    severity: 'critical',
    agentId: params.agentId,
    taskId: params.taskId ?? null,
    subtaskId: params.subtaskId ?? null,
    controlTriggered: 'Digital Immune System Quarantine & Access Revocation',
    outcome: 'quarantined',
    description: `${agent.name} placed in quarantine by ${params.actorId}: ${params.reason}`,
    evidence: {
      reason: params.reason,
      previousAvailability: agent.availability,
      revokedPendingSubtasks: true,
    },
    actorId: params.actorId,
  });

  const updated = (await getAgentById(params.agentId))!;
  eventBus.publish('agent:quarantined', {
    agent: updated,
    reason: params.reason,
    actorId: params.actorId,
  });
  eventBus.publish('agent:updated', { agent: updated });
  return updated;
}

export async function releaseAgentFromQuarantine(params: {
  agentId: string;
  actorId: string;
  note?: string;
}): Promise<AgentDNA> {
  const db = await getDb();
  const agent = await getAgentById(params.agentId);
  if (!agent) {
    throw new Error(`Agent ${params.agentId} not found`);
  }

  const now = new Date().toISOString();
  await db.run(
    `UPDATE agents
     SET is_quarantined = 0,
         quarantine_reason = NULL,
         availability = 'available',
         current_district = CASE WHEN is_synthetic_adversary = 1 THEN 'arena' ELSE 'guild' END,
         current_station = home_station,
         workflow_state = 'idle',
         updated_at = ?
     WHERE id = ?`,
    now,
    params.agentId,
  );

  await unblockAgentCollaborationEdges(params.agentId);

  await recordSecurityEvent({
    eventType: 'AGENT_RELEASED',
    severity: 'info',
    agentId: params.agentId,
    controlTriggered: 'Human Supervisor Quarantine Release',
    outcome: 'approved',
    description: `${agent.name} released from quarantine by ${params.actorId}${params.note ? `: ${params.note}` : ''}`,
    evidence: { note: params.note || 'Cleared by supervisor review' },
    actorId: params.actorId,
  });

  await appendAuditLog({
    actorId: params.actorId,
    eventType: 'AGENT_QUARANTINE_RELEASED',
    targetId: params.agentId,
    summary: `Supervisor ${params.actorId} lifted quarantine on ${agent.name}`,
    payload: { note: params.note || null },
  });

  const updated = (await getAgentById(params.agentId))!;
  eventBus.publish('agent:released', { agent: updated, actorId: params.actorId });
  eventBus.publish('agent:updated', { agent: updated });
  return updated;
}
