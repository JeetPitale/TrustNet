import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { closeDb, getDb, resetDbConnection } from '../backend/src/db/database.js';
import { seedDatabaseIfEmpty } from '../backend/src/db/seed.js';
import { authorizeAgentAction } from '../backend/src/auth/authService.js';
import { getAgentById, listAgents } from '../backend/src/identity/identityService.js';
import { createAndLaunchTask, getTaskById } from '../backend/src/orchestration/orchestrator.js';
import { awardVerifiedXp, computeRankForXp } from '../backend/src/reputation/progressionService.js';
import { getTrustPassport } from '../backend/src/reputation/reputationService.js';
import { runSecurityScenario } from '../backend/src/security/securityLab.js';

describe('TrustNet Agentverse Classes, Ranks, Achievements & Security Separation', () => {
  let tmpDir: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnet-verse-'));
    await resetDbConnection(path.join(tmpDir, 'agentverse.db'));
    await seedDatabaseIfEmpty();
  });

  after(async () => {
    await closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('populates all 5 Agentverse classes with verified baseline XP and achievements', async () => {
    const agents = await listAgents({ includeAdversaries: true });
    assert.equal(agents.length, 11);
    assert.ok(agents.some((a) => a.id === 'agent-paradox' && a.homeStation === 'paradox-hq'));

    const classes = new Set(agents.map((a) => a.agentClass));
    assert.deepEqual(
      Array.from(classes).sort(),
      ['Analyst', 'Architect', 'Engineer', 'Guardian', 'Scout'],
    );

    const novaPassport = (await getTrustPassport('agent-nova-scout'))!;
    assert.ok(novaPassport.agent.xp > 0);
    assert.ok(novaPassport.achievements.some((a) => a.badgeKey === 'first_mission_completed'));
    assert.ok(novaPassport.achievements.some((a) => a.badgeKey === 'reliable_teammate'));

    const sentinelPassport = (await getTrustPassport('agent-sentinel-verify'))!;
    assert.ok(
      sentinelPassport.achievements.some((a) => a.badgeKey === 'security_sentinel'),
      'Guardian Sentinel-Verify should unlock Security Sentinel from independent certifications',
    );
  });

  it('rejects XP award without a verified work receipt and never lets Legend rank bypass permissions', async () => {
    await assert.rejects(async () => {
      await awardVerifiedXp({
        agentId: 'agent-nova-scout',
        taskId: 'task-fake',
        receiptId: 'rcp-does-not-exist',
        deltaXp: 500,
        reason: 'Fake XP attempt',
      });
    }, /Cannot award XP without a verified passed work receipt/);

    // Even if Nova-Scout reaches Legend rank (>= 900 XP), it still cannot certify validation without scope
    const db = await getDb();
    await db.run(`UPDATE agents SET xp = 950, rank = 'Legend' WHERE id = 'agent-nova-scout'`);
    const legendScout = (await getAgentById('agent-nova-scout'))!;
    assert.equal(legendScout.rank, 'Legend');
    assert.equal(computeRankForXp(950), 'Legend');

    const authCheck = await authorizeAgentAction({
      claimedAgentId: 'agent-nova-scout',
      requiredPermission: 'validation:certify',
    });
    assert.equal(authCheck.authorized, false);
    assert.equal(authCheck.code, 'INSUFFICIENT_SCOPE');
  });

  it('unlocks Resilient Squad badge on real automatic replacement in Corrupted Mission', async () => {
    const res = await runSecurityScenario('bad-work', { stepDelayMs: 0 });
    assert.equal(res.attackSucceeded, false);
    assert.ok(res.replacementAgent, 'Expected backup Analyst to take over');

    const replacementPassport = (await getTrustPassport(res.replacementAgent!.id))!;
    assert.ok(
      replacementPassport.achievements.some((a) => a.badgeKey === 'resilient_squad'),
      'Replacement agent should unlock Resilient Squad backed by verified recovery receipt',
    );
    assert.ok(
      replacementPassport.achievements.some((a) => a.badgeKey === 'accuracy_specialist'),
    );

    // Ensure faulty agent Mirage-Spec gained 0 XP and unlocked 0 achievements
    const miragePassport = (await getTrustPassport('agent-mirage-spec'))!;
    assert.equal(miragePassport.agent.xp, 0);
    assert.equal(miragePassport.achievements.length, 0);
  });

  it('executes Architect + Engineer + Guardian quest pipeline with class-matched squad', async () => {
    const launch = await createAndLaunchTask({
      title: 'Agentverse Critical SecOps Blueprint',
      objective:
        'Deploy OIDC, SBOM scanning, PII redaction, and SIEM audit vault under $8,500 budget.',
      difficulty: 'Critical',
      requiredClasses: ['Architect', 'Engineer', 'Guardian'],
      xpReward: 150,
      constraints: {
        maxBudget: 8500,
        minAttendees: 200,
        minContingencyPct: 10,
        requiredCategories: ['identity', 'appsec', 'data-guard', 'audit'],
        dietaryRequirements: [],
        requireHumanApproval: false,
        taskTemplate: 'vendor-security-triage',
      },
      stepDelayMs: 0,
      runAsync: false,
    });
    await launch.promise;

    const detail = (await getTaskById(launch.task.id))!;
    assert.equal(detail.task.status, 'completed');
    assert.equal(detail.task.difficulty, 'Critical');
    assert.equal(detail.subtasks[0].assignedAgentId, 'agent-lyra-arch');
    assert.equal(detail.subtasks[1].assignedAgentId, 'agent-forge-core');
    assert.equal(detail.subtasks[2].assignedAgentId, 'agent-sentinel-verify');
  });
});
