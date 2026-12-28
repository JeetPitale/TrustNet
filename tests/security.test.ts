import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../backend/src/index.js';
import { closeDb, getDb, resetDbConnection } from '../backend/src/db/database.js';
import { seedDatabaseIfEmpty } from '../backend/src/db/seed.js';
import { verifyAuditChain } from '../backend/src/audit/auditService.js';
import { config } from '../backend/src/config.js';
import { authorizeAgentAction } from '../backend/src/auth/authService.js';
import { getAgentById } from '../backend/src/identity/identityService.js';
import { submitWorkReceipt } from '../backend/src/reputation/reputationService.js';
import { runSecurityScenario } from '../backend/src/security/securityLab.js';

describe('TrustNet Security Controls, Auth & Adversarial Lab', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnet-sec-'));
    await resetDbConnection(path.join(tmpDir, 'security.db'));
    await seedDatabaseIfEmpty();

    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('blocks unauthenticated HTTP mutations with 401 and allows authenticated supervisor actions', async () => {
    const unauthQuarantine = await fetch(`${baseUrl}/api/agents/agent-nova-scout/quarantine`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Unauthorized attempt' }),
    });
    assert.equal(unauthQuarantine.status, 401);

    const unauthPerm = await fetch(`${baseUrl}/api/agents/agent-nova-scout/permissions`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ permissions: ['task:read'] }),
    });
    assert.equal(unauthPerm.status, 401);

    // Bad passkey rejected
    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: 'wrong-password' }),
    });
    assert.equal(badLogin.status, 401);

    // Valid login succeeds and grants access via Bearer token
    const goodLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: config.supervisorPasskey, supervisorName: 'QA Supervisor' }),
    });
    assert.equal(goodLogin.status, 200);
    const loginJson = (await goodLogin.json()) as { token: string };
    assert.ok(loginJson.token);

    // Scoped Demo Test login succeeds for oversight while permanent admin agent creation is blocked (403)
    const demoLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: config.demoTestPasskey, supervisorName: 'Demo Evaluator' }),
    });
    assert.equal(demoLogin.status, 200);
    const demoJson = (await demoLogin.json()) as { token: string; session: { role: string } };
    assert.equal(demoJson.session.role, 'demo_tester');

    const demoBlockedAdmin = await fetch(`${baseUrl}/api/agents`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${demoJson.token}`,
      },
      body: JSON.stringify({
        name: 'RogueDemoAgent',
        handle: 'rogue-demo',
        owner: 'Demo',
        roleCategory: 'research',
        specialization: 'Test',
        bio: 'Test agent registration',
        capabilities: ['research'],
        permissions: ['task:read'],
      }),
    });
    assert.equal(demoBlockedAdmin.status, 403);

    // Check scoped permission enforcement when agent lacks scope
    const scopeCheck = await authorizeAgentAction({
      claimedAgentId: 'agent-nova-scout',
      requiredPermission: 'validation:certify',
    });
    assert.equal(scopeCheck.authorized, false);
    assert.equal(scopeCheck.code, 'INSUFFICIENT_SCOPE');
  });

  it('Scenario 1: blocks identity impersonation & forged Ed25519 signatures', async () => {
    const res = await runSecurityScenario('impersonation');
    assert.equal(res.attackSucceeded, false);
    assert.equal(res.probes.length, 2);
    assert.ok(res.probes.every((p) => p.blocked));
    assert.ok(res.attackerAgent.reputationAfter < res.attackerAgent.reputationBefore);
    assert.equal(res.attackerAgent.quarantined, true);
    assert.ok(res.auditEvidence.length > 0);
  });

  it('Scenario 2: rejects self-issued, fabricated, and duplicate work receipts', async () => {
    const novaBefore = (await getAgentById('agent-nova-scout'))!.reputation;
    const res = await runSecurityScenario('fake-reviews');
    assert.equal(res.attackSucceeded, false);
    assert.equal(res.probes.length, 3);
    assert.ok(res.probes.every((p) => p.blocked));

    // Verify zero illegal reputation boost occurred for Nova-Scout
    const novaAfter = (await getAgentById('agent-nova-scout'))!.reputation;
    assert.equal(novaAfter, novaBefore);

    // Extra direct test: forged missing task/subtask receipt
    const missingRef = await submitWorkReceipt({
      agentId: 'agent-specter-probe',
      taskId: 'task-does-not-exist',
      subtaskId: 'sub-does-not-exist',
      issuerId: 'agent-sentinel-verify',
      outputHash: 'abc',
      validationResult: 'passed',
      summary: 'Fake completion',
    });
    assert.equal(missingRef.accepted, false);
    assert.equal(missingRef.rejectionCode, 'UNKNOWN_TASK_OR_SUBTASK');
  });

  it('Scenario 3: detects bad work, quarantines faulty agent, and completes task via replacement', async () => {
    const res = await runSecurityScenario('bad-work', { stepDelayMs: 0 });
    assert.equal(res.attackSucceeded, false);
    assert.equal(res.attackerAgent.quarantined, true);
    assert.ok(res.attackerAgent.reputationAfter < res.attackerAgent.reputationBefore);
    assert.ok(res.replacementAgent, 'Expected qualified replacement agent to take over');
    assert.notEqual(res.replacementAgent!.id, res.attackerAgent.id);

    const taskDetailRes = await fetch(`${baseUrl}/api/tasks/${res.taskId}`);
    assert.equal(taskDetailRes.status, 200);
    const taskDetail = (await taskDetailRes.json()) as {
      task: { status: string; finalResult: { totalAllocated: number; certified: boolean } };
      subtasks: Array<{ stage: string; previousAgentId: string | null; assignedAgentId: string }>;
    };
    assert.equal(taskDetail.task.status, 'completed');
    assert.equal(taskDetail.task.finalResult.certified, true);
    assert.ok(taskDetail.task.finalResult.totalAllocated <= 5000);

    const budgetSub = taskDetail.subtasks.find((s) => s.stage === 'budgeting')!;
    assert.equal(budgetSub.previousAgentId, 'agent-mirage-spec');
    assert.notEqual(budgetSub.assignedAgentId, 'agent-mirage-spec');
  });

  it('maintains a tamper-evident SHA-256 audit hash chain and detects tampering', async () => {
    const validCheck = await verifyAuditChain();
    assert.equal(validCheck.valid, true);
    assert.ok(validCheck.totalEntries >= 10);

    // Simulate direct SQLite tampering and confirm verifyAuditChain detects the exact row
    const db = await getDb();
    await db.run(`UPDATE audit_logs SET summary = 'TAMPERED_RECORD' WHERE seq = 2`);
    const tamperedCheck = await verifyAuditChain();
    assert.equal(tamperedCheck.valid, false);
    assert.equal(tamperedCheck.brokenAtSeq, 2);
  });
});
