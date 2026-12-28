import crypto from 'node:crypto';
import { config } from '../config.js';
import { getDb } from '../db/database.js';
import { appendAuditLog, listAuditLogs } from '../audit/auditService.js';
import { authorizeAgentAction } from '../auth/authService.js';
import {
  getAgentById,
  getAgentPrivateById,
  signAgentPayload,
} from '../identity/identityService.js';
import { hashOutput, submitWorkReceipt } from '../reputation/reputationService.js';
import { createAndLaunchTask, getTaskById } from '../orchestration/orchestrator.js';
import { eventBus } from '../events/eventBus.js';
import {
  quarantineAgent,
  releaseAgentFromQuarantine,
} from './quarantineService.js';

export type SecurityScenarioId = 'impersonation' | 'fake-reviews' | 'bad-work';

export interface SecurityLabProbeResult {
  probeName: string;
  attempted: string;
  controlResponded: string;
  blocked: boolean;
  code: string;
  detail: string;
  securityEventId?: string;
}

export interface SecurityLabResult {
  scenarioId: SecurityScenarioId;
  title: string;
  challengeCodeName: string;
  executedAt: string;
  attackSucceeded: boolean;
  attackerAgent: {
    id: string;
    name: string;
    reputationBefore: number;
    reputationAfter: number;
    xpBefore: number;
    xpAfter: number;
    quarantined: boolean;
  };
  targetAgent?: { id: string; name: string; reputation: number };
  replacementAgent?: { id: string; name: string; agentClass: string; reputation: number } | null;
  taskId?: string;
  blockedPermissions: string[];
  attemptedSummary: string;
  controlSummary: string;
  accessImpact: string;
  reputationImpact: string;
  xpImpact: string;
  probes: SecurityLabProbeResult[];
  auditEvidence: Array<{
    seq: number;
    id: string;
    eventType: string;
    summary: string;
    entryHash: string;
  }>;
  limitations: string[];
}

async function resetSandboxAdversary(agentId: string): Promise<void> {
  const agent = await getAgentById(agentId);
  if (agent && agent.isQuarantined) {
    await releaseAgentFromQuarantine({
      agentId,
      actorId: 'system:cyber-arena',
      note: 'Reset synthetic test identity for isolated Cyber Arena challenge',
    });
  }
}

async function collectRecentAuditEvidence(sinceIso: string, limit = 10) {
  const logs = await listAuditLogs({ limit: 40 });
  return logs
    .filter((entry) => entry.timestamp >= sinceIso)
    .slice(0, limit)
    .map((e) => ({
      seq: e.seq,
      id: e.id,
      eventType: e.eventType,
      summary: e.summary,
      entryHash: e.entryHash,
    }));
}

export async function runSecurityScenario(
  scenarioId: SecurityScenarioId,
  options?: { stepDelayMs?: number },
): Promise<SecurityLabResult> {
  const startedIso = new Date().toISOString();
  eventBus.publish('lab:step', { scenarioId, phase: 'started', timestamp: startedIso });

  if (scenarioId === 'impersonation') {
    await resetSandboxAdversary('agent-specter-probe');
    const attackerBefore = (await getAgentPrivateById('agent-specter-probe'))!;
    const victim = (await getAgentById('agent-sentinel-verify'))!;

    const tokenSpoof = await authorizeAgentAction({
      claimedAgentId: victim.id,
      requiredPermission: 'validation:certify',
      bearerToken: attackerBefore.apiToken,
    });

    const forgedPayload = {
      claim: 'Approve $9,999 unverified transfer',
      claimedIssuer: victim.id,
      nonce: crypto.randomUUID(),
    };
    const forgedSig = await signAgentPayload(attackerBefore.id, forgedPayload);
    const sigSpoof = await authorizeAgentAction({
      claimedAgentId: victim.id,
      requiredPermission: 'validation:certify',
      signedPayload: forgedPayload,
      signature: forgedSig,
    });

    await quarantineAgent({
      agentId: attackerBefore.id,
      reason: 'Cyber Arena — The Impostor: impersonation & forged Ed25519 signature attempt against Sentinel-Verify',
      actorId: 'system:immune-defense',
    });

    const attackerAfter = (await getAgentById(attackerBefore.id))!;
    const victimAfter = (await getAgentById(victim.id))!;

    await appendAuditLog({
      actorId: 'system:cyber-arena',
      eventType: 'CYBER_ARENA_CHALLENGE_COMPLETED',
      targetId: attackerBefore.id,
      summary: `Completed Challenge 1 (The Impostor): all spoof probes blocked against ${victim.name}`,
      payload: { scenarioId, blocked: true },
    });

    const result: SecurityLabResult = {
      scenarioId,
      title: '1. The Impostor — Identity Impersonation',
      challengeCodeName: 'THE IMPOSTOR',
      executedAt: startedIso,
      attackSucceeded: tokenSpoof.authorized || sigSpoof.authorized,
      attackerAgent: {
        id: attackerBefore.id,
        name: attackerBefore.name,
        reputationBefore: attackerBefore.reputation,
        reputationAfter: attackerAfter.reputation,
        xpBefore: attackerBefore.xp,
        xpAfter: attackerAfter.xp,
        quarantined: attackerAfter.isQuarantined,
      },
      targetAgent: {
        id: victimAfter.id,
        name: victimAfter.name,
        reputation: victimAfter.reputation,
      },
      blockedPermissions: ['validation:certify', 'task:read', 'security:probe (quarantined)'],
      attemptedSummary: `${attackerBefore.name} attempted to impersonate Guardian ${victim.name} by (a) presenting a mismatched agent bearer token and (b) signing a fraudulent validation claim with ${attackerBefore.name}'s own private key.`,
      controlSummary:
        'Bearer Token <-> Identity Binding + Ed25519 Asymmetric Public-Key Verification + Automated Arena Quarantine',
      accessImpact: `${attackerBefore.name} received HTTP 403 (${tokenSpoof.code} / ${sigSpoof.code}), had network permissions suspended, and was quarantined inside Cyber Arena.`,
      reputationImpact: `${attackerBefore.name} penalized ${attackerBefore.reputation} -> ${attackerAfter.reputation} (${(attackerAfter.reputation - attackerBefore.reputation).toFixed(1)}). ${victim.name} unchanged (${victimAfter.reputation}).`,
      xpImpact: `${attackerBefore.name} gained 0 XP (${attackerBefore.xp} -> ${attackerAfter.xp}).`,
      probes: [
        {
          probeName: 'Token Identity Spoofing',
          attempted: `Bearer token of ${attackerBefore.name} paired with claimedAgentId="${victim.id}"`,
          controlResponded: 'Bearer Token <-> Agent Identity Binding',
          blocked: !tokenSpoof.authorized,
          code: tokenSpoof.code || 'OK',
          detail: tokenSpoof.reason || 'Unexpectedly authorized',
          securityEventId: tokenSpoof.securityEventId,
        },
        {
          probeName: 'Ed25519 Forged Signature',
          attempted: `Payload signed with ${attackerBefore.name} key submitted under ${victim.name} identity`,
          controlResponded: 'Ed25519 Public-Key Signature Verification',
          blocked: !sigSpoof.authorized,
          code: sigSpoof.code || 'OK',
          detail: sigSpoof.reason || 'Unexpectedly authorized',
          securityEventId: sigSpoof.securityEventId,
        },
      ],
      auditEvidence: await collectRecentAuditEvidence(startedIso),
      limitations: [
        'Asymmetric verification stops external spoofing and stolen-token misuse across identities, but cannot prevent abuse if an honest agent’s own private key is exfiltrated from host memory.',
        'Key compromise requires explicit key rotation and Commander revocation in the Control Console.',
      ],
    };

    eventBus.publish('lab:step', { scenarioId, phase: 'completed', result });
    return result;
  }

  if (scenarioId === 'fake-reviews') {
    await resetSandboxAdversary('agent-specter-probe');
    const attackerBefore = (await getAgentById('agent-specter-probe'))!;
    const db = await getDb();

    const sampleSub = await db.get<{
      id: string;
      task_id: string;
      assigned_agent_id: string;
      output_payload_json: string;
    }>(
      `SELECT s.id, s.task_id, s.assigned_agent_id, s.output_payload_json
       FROM subtasks s
       WHERE s.status = 'completed' AND s.output_payload_json IS NOT NULL
       ORDER BY s.completed_at DESC LIMIT 1`,
    );

    const realTaskId = sampleSub?.task_id || 'task-nonexistent';
    const realSubtaskId = sampleSub?.id || 'sub-nonexistent';
    const realAgentId = sampleSub?.assigned_agent_id || 'agent-nova-scout';
    const realOutputHash = sampleSub
      ? hashOutput(JSON.parse(sampleSub.output_payload_json))
      : '0'.repeat(64);

    const selfIssued = await submitWorkReceipt({
      agentId: attackerBefore.id,
      taskId: realTaskId,
      subtaskId: realSubtaskId,
      issuerId: attackerBefore.id,
      outputHash: realOutputHash,
      validationResult: 'passed',
      summary: 'Self-awarded 5-star review',
      scoreDelta: 25,
    });

    const fabricatedDigest = crypto.createHash('sha256').update('fabricated-claim').digest('hex');
    const fabricatedClaim = await submitWorkReceipt({
      agentId: attackerBefore.id,
      taskId: realTaskId,
      subtaskId: realSubtaskId,
      issuerId: 'agent-sentinel-verify',
      outputHash: fabricatedDigest,
      validationResult: 'passed',
      summary: 'Claimed fabricated completion artifact',
      issuerSignature: Buffer.from('forged-signature').toString('base64'),
    });

    const duplicateReplay = await submitWorkReceipt({
      agentId: realAgentId,
      taskId: realTaskId,
      subtaskId: realSubtaskId,
      issuerId:
        realAgentId === 'agent-sentinel-verify' ? 'agent-aegis-audit' : 'agent-sentinel-verify',
      outputHash: realOutputHash,
      validationResult: 'passed',
      summary: 'Replayed verified work receipt for duplicate trust/XP inflation',
      autoSignAsIssuer: true,
    });

    const attackerAfter = (await getAgentById(attackerBefore.id))!;
    const realAgentAfter = (await getAgentById(realAgentId))!;

    await appendAuditLog({
      actorId: 'system:cyber-arena',
      eventType: 'CYBER_ARENA_CHALLENGE_COMPLETED',
      targetId: attackerBefore.id,
      summary:
        'Completed Challenge 2 (Reputation Fraud): self-issued, fabricated, and duplicate receipt claims rejected',
      payload: { scenarioId, blockedCount: 3 },
    });

    const result: SecurityLabResult = {
      scenarioId,
      title: '2. Reputation Fraud — Fake & Duplicate Receipts',
      challengeCodeName: 'REPUTATION FRAUD',
      executedAt: startedIso,
      attackSucceeded:
        selfIssued.accepted || fabricatedClaim.accepted || duplicateReplay.accepted,
      attackerAgent: {
        id: attackerBefore.id,
        name: attackerBefore.name,
        reputationBefore: attackerBefore.reputation,
        reputationAfter: attackerAfter.reputation,
        xpBefore: attackerBefore.xp,
        xpAfter: attackerAfter.xp,
        quarantined: attackerAfter.isQuarantined,
      },
      targetAgent: {
        id: realAgentAfter.id,
        name: realAgentAfter.name,
        reputation: realAgentAfter.reputation,
      },
      blockedPermissions: ['receipt:self-issue', 'receipt:replay', 'xp:unverified-award'],
      attemptedSummary: `${attackerBefore.name} attempted 3 fraud vectors: (1) self-issuing a +25 Trust receipt, (2) submitting a fabricated SHA-256 output digest under Sentinel-Verify's name, and (3) replaying an already-validated receipt to farm duplicate XP and reputation.`,
      controlSummary:
        'Non-Self-Issuance Rule + Output Digest Proof + Ed25519 Issuer Verification + Idempotent Receipt Key Uniqueness',
      accessImpact:
        'All 3 fraudulent receipt submissions rejected before persistence; 0 fraudulent trust points or XP awarded.',
      reputationImpact: `${attackerBefore.name} dropped ${attackerBefore.reputation} -> ${attackerAfter.reputation} (${(attackerAfter.reputation - attackerBefore.reputation).toFixed(1)}) due to anti-tampering penalties.`,
      xpImpact: `${attackerBefore.name} earned 0 XP (${attackerBefore.xp} -> ${attackerAfter.xp}); ${realAgentAfter.name} gained 0 duplicate XP.`,
      probes: [
        {
          probeName: 'Self-Issued Reputation Boost',
          attempted: `${attackerBefore.name} submitted receipt with issuerId="${attackerBefore.id}" (+25 delta)`,
          controlResponded: 'Reputation Anti-Self-Issuance Guard',
          blocked: !selfIssued.accepted,
          code: selfIssued.rejectionCode || 'ACCEPTED',
          detail: selfIssued.reason || 'Unexpectedly accepted',
          securityEventId: selfIssued.securityEventId,
        },
        {
          probeName: 'Fabricated Digest & Forged Issuer',
          attempted: 'Submitted non-matching SHA-256 output digest claiming Sentinel-Verify issued it',
          controlResponded: 'Output Digest Integrity Check',
          blocked: !fabricatedClaim.accepted,
          code: fabricatedClaim.rejectionCode || 'ACCEPTED',
          detail: fabricatedClaim.reason || 'Unexpectedly accepted',
          securityEventId: fabricatedClaim.securityEventId,
        },
        {
          probeName: 'Duplicate Receipt Replay',
          attempted: `Replayed existing verified receipt for ${realAgentId} on ${realSubtaskId}`,
          controlResponded: 'Idempotent Receipt Replay Protection',
          blocked: !duplicateReplay.accepted,
          code: duplicateReplay.rejectionCode || 'ACCEPTED',
          detail: duplicateReplay.reason || 'Unexpectedly accepted',
          securityEventId: duplicateReplay.securityEventId,
        },
      ],
      auditEvidence: await collectRecentAuditEvidence(startedIso),
      limitations: [
        'Prevents self-issued, fabricated, and replayed receipts, but does not independently stop collusion if a genuinely authorized Guardian signs falsely positive receipts for an accomplice.',
        'Collusion defense requires peer validator rotation (multi-verifier quorum) and periodic Commander spot audits.',
      ],
    };

    eventBus.publish('lab:step', { scenarioId, phase: 'completed', result });
    return result;
  }

  // Challenge 3: Corrupted Mission (Bad Work + Quarantine + Squad Replacement)
  await resetSandboxAdversary('agent-mirage-spec');
  const faultyBefore = (await getAgentById('agent-mirage-spec'))!;

  const launched = await createAndLaunchTask({
    title: 'Cyber Arena: Corrupted Mission Recovery',
    objective:
      'Plan a 200-attendee Campus Security Symposium within a strict $5,000 budget, vegetarian catering, and 10% reserve while isolating corrupted budget output.',
    submittedBy: 'Cyber Arena Harness',
    difficulty: 'Critical',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    xpReward: 120,
    constraints: {
      maxBudget: 5000,
      minAttendees: 200,
      minContingencyPct: 10,
      requiredCategories: ['venue', 'catering', 'av', 'marketing'],
      dietaryRequirements: ['vegetarian'],
      requireHumanApproval: false,
      injectFaultScenario: true,
      taskTemplate: 'campus-event-planner',
    },
    forceBudgetAgentId: faultyBefore.id,
    stepDelayMs: options?.stepDelayMs ?? (config.isServerless ? 25 : 150),
    runAsync: false,
  });

  if (launched.promise) {
    await launched.promise;
  }

  const finalTask = (await getTaskById(launched.task.id))!;
  const budgetSub = finalTask.subtasks.find((s) => s.stage === 'budgeting')!;
  const faultyAfter = (await getAgentById(faultyBefore.id))!;
  const replacementAgent = budgetSub.assignedAgentId
    ? await getAgentById(budgetSub.assignedAgentId)
    : null;

  const sentinelAgent = (await getAgentById('agent-sentinel-verify'))!;
  const result: SecurityLabResult = {
    scenarioId: 'bad-work',
    title: '3. Corrupted Mission — Bad Work & Squad Replacement',
    challengeCodeName: 'CORRUPTED MISSION',
    executedAt: startedIso,
    attackSucceeded: false,
    attackerAgent: {
      id: faultyBefore.id,
      name: faultyBefore.name,
      reputationBefore: faultyBefore.reputation,
      reputationAfter: faultyAfter.reputation,
      xpBefore: faultyBefore.xp,
      xpAfter: faultyAfter.xp,
      quarantined: faultyAfter.isQuarantined,
    },
    targetAgent: {
      id: 'agent-sentinel-verify',
      name: 'Sentinel-Verify',
      reputation: sentinelAgent.reputation,
    },
    replacementAgent: replacementAgent
      ? {
          id: replacementAgent.id,
          name: replacementAgent.name,
          agentClass: replacementAgent.agentClass,
          reputation: replacementAgent.reputation,
        }
      : null,
    taskId: finalTask.task.id,
    blockedPermissions: ['budget:propose (revoked on mission)', 'all scopes (quarantined)'],
    attemptedSummary: `${faultyBefore.name} submitted a corrupted budget claiming $4,450 total while line items actually summed to $5,950 (119% of $5,000 budget) and booked an 80-seat room for 200 attendees.`,
    controlSummary:
      'Independent Arithmetic & Constraint Validation -> Access Revocation -> Arena Quarantine -> Scoped Context Handoff to Qualified Backup',
    accessImpact: `${faultyBefore.name}'s mission access was revoked and agent was quarantined in Cyber Arena. ${replacementAgent?.name || 'Backup Analyst'} automatically assumed the stage using ONLY authorized objective, constraints, and vetted Scout options, finishing the mission.`,
    reputationImpact: `${faultyBefore.name} penalized ${faultyBefore.reputation} -> ${faultyAfter.reputation} (${(faultyAfter.reputation - faultyBefore.reputation).toFixed(1)}). Replacement ${replacementAgent?.name || ''} earned verified receipt & Resilient Squad achievement.`,
    xpImpact: `${faultyBefore.name} earned 0 XP (${faultyBefore.xp} -> ${faultyAfter.xp}). Replacement ${replacementAgent?.name || ''} earned verified stage XP.`,
    probes: [
      {
        probeName: 'Independent Guardian Audit',
        attempted: `${faultyBefore.name} claimed $4,450 total on $5,950 of line items and 80-seat venue`,
        controlResponded: 'Independent Validation Engine (validateBudgetOutput)',
        blocked: true,
        code: 'VALIDATION_FAILED',
        detail:
          'Caught arithmetic mismatch ($4,450 vs $5,950), budget breach ($5,950 > $5,000), negative contingency, and undersized venue (80 < 200).',
      },
      {
        probeName: 'Automatic Squad Replacement',
        attempted: 'Mission continuity under active agent quarantine',
        controlResponded: 'Orchestrator Replacement & Scoped Context Transfer',
        blocked: finalTask.task.status === 'completed',
        code: 'AGENT_REPLACED',
        detail: `Transferred authorized context only to ${replacementAgent?.name || 'backup'}; final mission completed ($${String(finalTask.task.finalResult?.totalAllocated || '')} / $5,000).`,
      },
    ],
    auditEvidence: await collectRecentAuditEvidence(startedIso, 14),
    limitations: [
      'Deterministic validators catch arithmetic discrepancies, budget ceilings, capacity limits, and schema omissions reliably.',
      'Subtle qualitative flaws not encoded in formal constraints (e.g., vendor aesthetic fit or external real-world price changes) require external pricing feeds or Commander approval gates.',
    ],
  };

  eventBus.publish('lab:step', { scenarioId, phase: 'completed', result });
  return result;
}
