import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { closeDb, resetDbConnection } from '../backend/src/db/database.js';
import { seedDatabaseIfEmpty } from '../backend/src/db/seed.js';
import { verifyAuditChain } from '../backend/src/audit/auditService.js';
import {
  createAndLaunchTask,
  decideApproval,
  getTaskById,
  listApprovalRequests,
  pauseTask,
  resumeTask,
  stopTask,
} from '../backend/src/orchestration/orchestrator.js';
import { getTrustPassport } from '../backend/src/reputation/reputationService.js';

describe('TrustNet Multi-Agent Collaboration & Human Control', () => {
  let tmpDir: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnet-collab-'));
    resetDbConnection(path.join(tmpDir, 'test.db'));
    await seedDatabaseIfEmpty();
  });

  after(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('seeds baseline society and completes 3-agent Campus Event Budget Planner collaboration', () => {
    const launch = createAndLaunchTask({
      title: 'Acceptance Demo: Campus AI Symposium',
      objective:
        'Plan a 200-attendee symposium under $5,000 budget with vegetarian catering and 10% reserve.',
      submittedBy: 'Test Runner',
      constraints: {
        maxBudget: 5000,
        minAttendees: 200,
        minContingencyPct: 10,
        requiredCategories: ['venue', 'catering', 'av', 'marketing'],
        dietaryRequirements: ['vegetarian'],
        requireHumanApproval: false,
        taskTemplate: 'campus-event-planner',
      },
      stepDelayMs: 0,
      runAsync: false,
    });

    return launch.promise!.then(() => {
      const detail = getTaskById(launch.task.id)!;
      assert.equal(detail.task.status, 'completed');
      assert.equal(detail.task.progressPct, 100);
      assert.equal(detail.subtasks.length, 3);
      assert.ok(detail.subtasks.every((s) => s.validationStatus === 'passed'));

      const assignedIds = new Set(detail.subtasks.map((s) => s.assignedAgentId));
      assert.equal(assignedIds.size, 3, 'Expected 3 distinct agents collaborating');

      const finalResult = detail.task.finalResult!;
      const total = Number(finalResult.totalAllocated);
      const reserve = Number(finalResult.contingencyReserve);
      assert.ok(total <= 5000, `Total ${total} must be <= 5000`);
      assert.ok(reserve >= 500, `Reserve ${reserve} must be >= 500`);
      assert.ok(detail.messages.every((m) => m.signatureValid), 'All messages must be signed');

      const researchAgentId = detail.subtasks.find((s) => s.stage === 'research')!.assignedAgentId!;
      const passport = getTrustPassport(researchAgentId)!;
      assert.ok(passport.recentReceipts.some((r) => r.taskId === launch.task.id));
    });
  });

  it('supports configurable task templates (cloud-cost-optimization)', async () => {
    const launch = createAndLaunchTask({
      title: 'Cloud Fleet Optimization Audit',
      objective: 'Optimize cluster compute, storage, observability, and network under $10,000',
      constraints: {
        maxBudget: 10000,
        minAttendees: 200,
        minContingencyPct: 12,
        requiredCategories: ['compute', 'storage', 'observability', 'network'],
        dietaryRequirements: [],
        requireHumanApproval: false,
        taskTemplate: 'cloud-cost-optimization',
      },
      stepDelayMs: 0,
      runAsync: false,
    });
    await launch.promise;

    const detail = getTaskById(launch.task.id)!;
    assert.equal(detail.task.status, 'completed');
    assert.ok(Number(detail.task.finalResult!.totalAllocated) <= 8800);
  });

  it('enforces pause, resume, and human commitment approval gate in backend', async () => {
    const launch = createAndLaunchTask({
      title: 'Approval-Gated Campus Fair',
      objective: 'Coordinate a 200-guest fair under $5,000 with human commitment gate.',
      constraints: {
        maxBudget: 5000,
        minAttendees: 200,
        minContingencyPct: 10,
        requiredCategories: ['venue', 'catering', 'av', 'marketing'],
        dietaryRequirements: ['vegetarian'],
        requireHumanApproval: true,
        taskTemplate: 'campus-event-planner',
      },
      stepDelayMs: 40,
      runAsync: false,
    });

    // Pause while running
    await new Promise((r) => setTimeout(r, 15));
    pauseTask(launch.task.id, 'Test Supervisor');
    assert.equal(getTaskById(launch.task.id)!.task.status, 'paused');

    resumeTask(launch.task.id, 'Test Supervisor');

    // Wait for awaiting_approval state
    for (let i = 0; i < 40; i += 1) {
      const current = getTaskById(launch.task.id)!;
      if (current.task.status === 'awaiting_approval') break;
      await new Promise((r) => setTimeout(r, 25));
    }

    const waiting = getTaskById(launch.task.id)!;
    assert.equal(waiting.task.status, 'awaiting_approval');
    const pending = listApprovalRequests('pending').find((a) => a.taskId === launch.task.id);
    assert.ok(pending, 'Expected pending approval request');

    decideApproval(pending!.id, 'approved', 'Test Supervisor', 'Approved by test');
    await launch.promise;

    const completed = getTaskById(launch.task.id)!;
    assert.equal(completed.task.status, 'completed');
  });

  it('immediately halts execution when human stops a running task', async () => {
    const launch = createAndLaunchTask({
      title: 'Emergency Stop Test Task',
      objective: 'Test emergency termination by human supervisor.',
      constraints: {
        maxBudget: 5000,
        minAttendees: 200,
        minContingencyPct: 10,
        requiredCategories: ['venue', 'catering', 'av', 'marketing'],
        dietaryRequirements: ['vegetarian'],
        requireHumanApproval: false,
        taskTemplate: 'campus-event-planner',
      },
      stepDelayMs: 120,
      runAsync: false,
    });

    await new Promise((r) => setTimeout(r, 30));
    stopTask(launch.task.id, 'Test Supervisor', 'Emergency halt');
    await launch.promise;

    const stopped = getTaskById(launch.task.id)!;
    assert.equal(stopped.task.status, 'stopped');
    assert.ok(stopped.subtasks.some((s) => s.status === 'cancelled'));
    assert.equal(verifyAuditChain().valid, true);
  });
});
