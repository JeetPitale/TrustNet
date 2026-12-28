import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type http from 'node:http';
import { after, before, describe, it } from 'node:test';
import { createApp } from '../backend/src/index.js';
import { closeDb, resetDbConnection } from '../backend/src/db/database.js';
import { seedDatabaseIfEmpty } from '../backend/src/db/seed.js';
import { config } from '../backend/src/config.js';

describe('TrustNet Full Production Server E2E (Static UI + REST + SSE)', () => {
  let tmpDir: string;
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trustnet-e2e-'));
    await resetDbConnection(path.join(tmpDir, 'e2e.db'));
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

  it('serves built React frontend and initial seeded network data', async () => {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(html.includes('<div id="root"></div>'));
    assert.ok(html.toLowerCase().includes('trustnet'));

    const netRes = await fetch(`${baseUrl}/api/network`);
    assert.equal(netRes.status, 200);
    const net = (await netRes.json()) as {
      agents: Array<{ id: string; did: string; privateKeyPem?: string; apiToken?: string }>;
      edges: Array<{ sourceId: string; targetId: string }>;
    };
    assert.equal(net.agents.length, 11);
    assert.ok(net.edges.length >= 3);
    // Ensure private keys and API tokens are never leaked to the frontend
    for (const agent of net.agents) {
      assert.equal(agent.privateKeyPem, undefined);
      assert.equal(agent.apiToken, undefined);
    }
  });

  it('streams live SSE events while executing a 3-agent task over HTTP', async () => {
    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/api/events`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);
    assert.ok(sseRes.headers.get('content-type')?.includes('text/event-stream'));

    const reader = sseRes.body!.getReader();
    const decoder = new TextDecoder();
    let sseBuffer = '';

    const pump = (async () => {
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          sseBuffer += decoder.decode(value, { stream: true });
        }
      } catch {
        // Expected on abort
      }
    })();

    // Launch live Campus Event Budget Planner via POST /api/tasks
    const createRes = await fetch(`${baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'HTTP E2E Campus Event Planner',
        objective: 'Plan 200-person campus tech summit under $5,000 with vegetarian catering and 10% reserve.',
        submittedBy: 'E2E Test',
        stepDelayMs: 25,
        constraints: {
          maxBudget: 5000,
          minAttendees: 200,
          minContingencyPct: 10,
          requiredCategories: ['venue', 'catering', 'av', 'marketing'],
          dietaryRequirements: ['vegetarian'],
          requireHumanApproval: false,
          taskTemplate: 'campus-event-planner',
        },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as { task: { id: string } };

    // Poll task until completed
    let finalStatus = '';
    for (let i = 0; i < 40; i += 1) {
      const tRes = await fetch(`${baseUrl}/api/tasks/${created.task.id}`);
      const tData = (await tRes.json()) as { task: { status: string } };
      finalStatus = tData.task.status;
      if (finalStatus === 'completed') break;
      await new Promise((r) => setTimeout(r, 40));
    }
    assert.equal(finalStatus, 'completed');

    await new Promise((r) => setTimeout(r, 60));
    controller.abort();
    await pump;

    assert.ok(sseBuffer.includes('event: connected'));
    assert.ok(sseBuffer.includes('event: task:created'));
    assert.ok(sseBuffer.includes('event: message:created'));
    assert.ok(sseBuffer.includes('event: task:completed'));
  });

  it('executes supervisor session controls, Security Lab HTTP endpoints, and audit verify', async () => {
    // Login as supervisor
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passkey: config.supervisorPasskey, supervisorName: 'E2E Admin' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = (await loginRes.json()) as { token: string };

    // Toggle permissions with auth
    const permRes = await fetch(`${baseUrl}/api/agents/agent-atlas-research/permissions`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ permissions: ['task:read', 'research:execute', 'approval:request'] }),
    });
    assert.equal(permRes.status, 200);
    const permData = (await permRes.json()) as { agent: { permissions: string[] } };
    assert.ok(permData.agent.permissions.includes('approval:request'));

    // Run Security Lab HTTP endpoints
    for (const scenario of ['impersonation', 'fake-reviews', 'bad-work'] as const) {
      const labRes = await fetch(`${baseUrl}/api/security-lab/run/${scenario}`, { method: 'POST' });
      assert.equal(labRes.status, 200);
      const labJson = (await labRes.json()) as { result: { attackSucceeded: boolean } };
      assert.equal(labJson.result.attackSucceeded, false);
    }

    // Test natural-language Ask Paradox mission orchestration
    const askRes = await fetch(`${baseUrl}/api/paradox/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: 'Plan a campus event within $5000 for 200 attendees',
        stepDelayMs: 20,
      }),
    });
    assert.equal(askRes.status, 201);
    const askJson = (await askRes.json()) as {
      task: { id: string; coordinatorId: string };
      analysisSummary: string;
    };
    assert.equal(askJson.task.coordinatorId, 'agent-paradox');
    assert.ok(askJson.analysisSummary.includes('5,000'));

    let askStatus = '';
    for (let i = 0; i < 40; i += 1) {
      const checkRes = await fetch(`${baseUrl}/api/tasks/${askJson.task.id}`);
      const checkJson = (await checkRes.json()) as { task: { status: string; paradoxSummary: string | null } };
      askStatus = checkJson.task.status;
      if (askStatus === 'completed') {
        assert.ok(checkJson.task.paradoxSummary?.includes('Paradox coordinated'));
        break;
      }
      await new Promise((r) => setTimeout(r, 40));
    }
    assert.equal(askStatus, 'completed');

    // Verify audit chain over HTTP
    const audRes = await fetch(`${baseUrl}/api/audit/verify`);
    assert.equal(audRes.status, 200);
    const audJson = (await audRes.json()) as {
      verification: { valid: boolean; totalEntries: number };
    };
    assert.equal(audJson.verification.valid, true);
    assert.ok(audJson.verification.totalEntries >= 20);
  });
});
