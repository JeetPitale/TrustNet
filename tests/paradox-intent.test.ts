import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../backend/src/index.js';
import { closeDb, resetDbConnection } from '../backend/src/db/database.js';
import { seedDatabaseIfEmpty } from '../backend/src/db/seed.js';

describe('TrustNet Ask Paradox Real Input & Differentiated Execution', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnet-intent-'));
    await resetDbConnection(path.join(tmpDir, 'intent.db'));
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

  async function waitForDone(taskId: string) {
    for (let i = 0; i < 60; i += 1) {
      const res = await fetch(`${baseUrl}/api/tasks/${taskId}`);
      const data = (await res.json()) as {
        task: { status: string; title: string; finalResult: Record<string, unknown> | null; paradoxSummary: string | null };
      };
      if (['completed', 'stopped', 'failed'].includes(data.task.status)) {
        return data.task;
      }
      await new Promise((r) => setTimeout(r, 30));
    }
    throw new Error(`Timed out waiting for task ${taskId}`);
  }

  it('rejects blank and malformed inputs without launching missions', async () => {
    const beforeTasks = (await (await fetch(`${baseUrl}/api/tasks`)).json()) as { tasks: unknown[] };

    for (const badPrompt of ['', '   ', '???', 'Plan event within $-500', 'Plan event within $40']) {
      const res = await fetch(`${baseUrl}/api/paradox/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: badPrompt }),
      });
      assert.equal(res.status, 400);
      const body = (await res.json()) as { error?: string };
      assert.ok(body.error && body.error.length > 5);
    }

    const afterTasks = (await (await fetch(`${baseUrl}/api/tasks`)).json()) as { tasks: unknown[] };
    assert.equal(afterTasks.tasks.length, beforeTasks.tasks.length);
  });

  it('responds cleanly to Hello and unsupported tasks without running a budget workflow', async () => {
    const beforeTasks = (await (await fetch(`${baseUrl}/api/tasks`)).json()) as { tasks: unknown[] };

    const helloRes = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Hello' }),
    });
    assert.equal(helloRes.status, 200);
    const helloBody = (await helloRes.json()) as {
      kind: string;
      intent: string;
      reply: string;
      supportedExamples: string[];
    };
    assert.equal(helloBody.kind, 'response');
    assert.equal(helloBody.intent, 'greeting');
    assert.ok(helloBody.reply.toLowerCase().includes('hello'));
    assert.ok(helloBody.reply.includes('deterministic'));
    assert.ok(helloBody.supportedExamples.length >= 3);

    const poetryRes = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: 'Write a poem about purple moons' }),
    });
    assert.equal(poetryRes.status, 200);
    const poetryBody = (await poetryRes.json()) as { kind: string; intent: string; reply: string };
    assert.equal(poetryBody.kind, 'response');
    assert.equal(poetryBody.intent, 'unsupported');
    assert.ok(poetryBody.reply.includes('deterministic'));

    const afterTasks = (await (await fetch(`${baseUrl}/api/tasks`)).json()) as { tasks: unknown[] };
    assert.equal(afterTasks.tasks.length, beforeTasks.tasks.length);
  });

  it('produces different, input-derived results for 200/$5,000 vs 50/$1,200 events', async () => {
    const r5000 = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Plan a campus event for 200 attendees within $5,000.',
        stepDelayMs: 10,
      }),
    });
    assert.equal(r5000.status, 201);
    const j5000 = (await r5000.json()) as { task: { id: string } };

    const r1200 = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Plan a campus event for 50 attendees within $1,200.',
        stepDelayMs: 10,
      }),
    });
    assert.equal(r1200.status, 201);
    const j1200 = (await r1200.json()) as { task: { id: string } };

    const [t5000, t1200] = await Promise.all([waitForDone(j5000.task.id), waitForDone(j1200.task.id)]);
    assert.equal(t5000.status, 'completed');
    assert.equal(t1200.status, 'completed');

    const total5000 = Number(t5000.finalResult?.totalAllocated);
    const cap5000 = Number(t5000.finalResult?.maxBudget);
    const total1200 = Number(t1200.finalResult?.totalAllocated);
    const cap1200 = Number(t1200.finalResult?.maxBudget);

    assert.equal(cap5000, 5000);
    assert.equal(cap1200, 1200);
    assert.ok(total5000 > 3000 && total5000 <= 4500);
    assert.ok(total1200 > 500 && total1200 <= 1080);
    assert.notEqual(total5000, total1200);
  });

  it('executes structured proposal comparison without currency budget confusion', async () => {
    const res = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Compare two fictional project proposals against a stated criterion.',
        stepDelayMs: 10,
      }),
    });
    assert.equal(res.status, 201);
    const created = (await res.json()) as { task: { id: string; constraints: { taskTemplate: string } } };
    assert.equal(created.task.constraints.taskTemplate, 'proposal-comparison');

    const done = await waitForDone(created.task.id);
    assert.equal(done.status, 'completed');
    assert.equal(done.finalResult?.resultType, 'comparison');
    assert.ok(Number(done.finalResult?.winnerScore) > Number(done.finalResult?.runnerUpScore));
    assert.ok(done.paradoxSummary?.includes('/100'));
  });
});
