import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { appendAuditLog, listAuditLogs, verifyAuditChain } from '../audit/auditService.js';
import {
  extractBearerOrCookieToken,
  loginSupervisor,
  logoutSupervisor,
  requireAdminSupervisor,
  requireSupervisorAuth,
  validateSupervisorToken,
  type AuthenticatedRequest,
} from '../auth/authService.js';
import { eventBus, type TrustNetEvent } from '../events/eventBus.js';
import {
  discoverQualifiedAgents,
  getAgentById,
  listAgents,
  registerAgent,
  updateAgentPermissions,
} from '../identity/identityService.js';
import { getExecutionModeLabel } from '../llm/llmAdapter.js';
import {
  createAndLaunchTask,
  decideApproval,
  getTaskById,
  listApprovalRequests,
  listCollaborationEdges,
  listTasks,
  pauseTask,
  resumeTask,
  stopTask,
} from '../orchestration/orchestrator.js';
import {
  getTrustPassport,
  listReputationEvents,
  listWorkReceipts,
  submitWorkReceipt,
} from '../reputation/reputationService.js';
import {
  quarantineAgent,
  releaseAgentFromQuarantine,
} from '../security/quarantineService.js';
import { listSecurityEvents } from '../security/securityService.js';
import { runSecurityScenario } from '../security/securityLab.js';
import { classifyAndParseParadoxPrompt } from '../orchestration/paradoxService.js';
import type { AgentAvailability, AgentClass, AgentPermissionScope } from '../types/domain.js';

export const apiRouter = Router();

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<void> | void;
const ah =
  (fn: AsyncRouteHandler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

function paramStr(val: string | string[]): string {
  return Array.isArray(val) ? val[0] : val;
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0].trim();
  return req.secure || forwardedProto === 'https';
}

const permissionScopeSchema = z.enum([
  'task:read',
  'research:execute',
  'budget:propose',
  'validation:certify',
  'approval:request',
  'security:probe',
]);

const agentClassSchema = z.enum(['Scout', 'Architect', 'Engineer', 'Guardian', 'Analyst']);

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    service: 'trustnet-agentverse-backend',
    executionMode: getExecutionModeLabel(),
    timestamp: new Date().toISOString(),
  });
});

// ---------------- SSE REAL-TIME EVENT STREAM ----------------
apiRouter.get('/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  res.write(
    `event: connected\ndata: ${JSON.stringify({
      ok: true,
      executionMode: getExecutionModeLabel(),
      timestamp: new Date().toISOString(),
    })}\n\n`,
  );

  const onEvent = (evt: TrustNetEvent) => {
    res.write(`id: ${evt.id}\nevent: ${evt.type}\ndata: ${JSON.stringify(evt)}\n\n`);
  };

  eventBus.on('event', onEvent);
  const keepAlive = setInterval(() => {
    res.write(`: heartbeat ${Date.now()}\n\n`);
  }, 20000);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(keepAlive);
    if (maxStreamTimer) clearTimeout(maxStreamTimer);
    eventBus.off('event', onEvent);
  };

  // Bound SSE connection duration on serverless functions so EventSource cleanly reconnects instead of hitting platform timeouts
  const maxStreamTimer = config.isServerless
    ? setTimeout(() => {
        cleanup();
        if (!res.writableEnded) res.end();
      }, 25_000)
    : null;

  req.on('close', cleanup);
});

// ---------------- SERVER-SIDE COMMANDER AUTH ----------------
apiRouter.get(
  '/auth/session',
  ah(async (req: Request, res: Response) => {
    const token = extractBearerOrCookieToken(req);
    const session = await validateSupervisorToken(token);
    res.json({
      authenticated: Boolean(session),
      session,
      demoPasskeyHint: config.isProduction ? undefined : config.supervisorPasskey,
    });
  }),
);

apiRouter.post(
  '/auth/login',
  ah(async (req: Request, res: Response) => {
    const schema = z.object({
      passkey: z.string().min(1),
      supervisorName: z.string().min(2).max(80).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid login payload', issues: parsed.error.issues });
      return;
    }

    const login = await loginSupervisor(parsed.data.passkey, parsed.data.supervisorName);
    if (!login) {
      res.status(401).json({ error: 'Invalid commander passkey', code: 'INVALID_CREDENTIALS' });
      return;
    }

    res.cookie('trustnet_session', login.token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttpsRequest(req),
      maxAge: 12 * 60 * 60 * 1000,
      path: '/',
    });

    res.json({
      authenticated: true,
      token: login.token,
      session: login.session,
    });
  }),
);

apiRouter.post(
  '/auth/logout',
  ah(async (req: Request, res: Response) => {
    const token = extractBearerOrCookieToken(req);
    await logoutSupervisor(token);
    res.clearCookie('trustnet_session', {
      path: '/',
      sameSite: 'lax',
      secure: isHttpsRequest(req),
    });
    res.json({ authenticated: false });
  }),
);

// ---------------- AGENTS, CLASSES & TRUST PASSPORT ----------------
apiRouter.get(
  '/agents',
  ah(async (req: Request, res: Response) => {
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const capability = typeof req.query.capability === 'string' ? req.query.capability : undefined;
    const agentClass =
      typeof req.query.agentClass === 'string' && req.query.agentClass
        ? (req.query.agentClass as AgentClass)
        : undefined;
    const availability =
      typeof req.query.availability === 'string'
        ? (req.query.availability as AgentAvailability)
        : undefined;
    const minReputation =
      typeof req.query.minReputation === 'string' && req.query.minReputation !== ''
        ? Number(req.query.minReputation)
        : undefined;
    const includeAdversaries = req.query.includeAdversaries !== 'false';

    const agents = await listAgents({
      search,
      capability,
      agentClass,
      availability,
      minReputation: Number.isFinite(minReputation) ? minReputation : undefined,
      includeAdversaries,
    });
    res.json({ agents });
  }),
);

apiRouter.get(
  '/agents/discover',
  ah(async (req: Request, res: Response) => {
    const capability = typeof req.query.capability === 'string' ? req.query.capability : undefined;
    const agentClass =
      typeof req.query.agentClass === 'string' && req.query.agentClass
        ? (req.query.agentClass as AgentClass)
        : undefined;
    const permission =
      typeof req.query.permission === 'string'
        ? (req.query.permission as AgentPermissionScope)
        : undefined;
    const minReputation =
      typeof req.query.minReputation === 'string' ? Number(req.query.minReputation) : undefined;
    const agents = await discoverQualifiedAgents({
      agentClass,
      requiredCapability: capability,
      requiredPermission: permission,
      minReputation: Number.isFinite(minReputation) ? minReputation : undefined,
      allowBusy: req.query.allowBusy === 'true',
    });
    res.json({ agents });
  }),
);

apiRouter.post(
  '/agents',
  requireSupervisorAuth,
  requireAdminSupervisor,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      name: z.string().min(2).max(60),
      handle: z.string().min(2).max(40).regex(/^[a-zA-Z0-9-]+$/),
      owner: z.string().min(2).max(80),
      agentClass: agentClassSchema.optional(),
      roleCategory: z.enum(['research', 'budgeting', 'verification']),
      specialization: z.string().min(3).max(120),
      bio: z.string().min(5).max(300),
      capabilities: z.array(z.string().min(2)).min(1),
      permissions: z.array(permissionScopeSchema).min(1),
      accentHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
      reputation: z.number().min(0).max(100).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid agent definition', issues: parsed.error.issues });
      return;
    }

    const agent = await registerAgent({
      ...parsed.data,
      actorId: `human:${req.supervisor!.supervisorName}`,
    });
    res.status(201).json({ agent });
  }),
);

apiRouter.get(
  '/agents/:id/passport',
  ah(async (req: Request, res: Response) => {
    const passport = await getTrustPassport(paramStr(req.params.id));
    if (!passport) {
      res.status(404).json({ error: 'Agent not found' });
      return;
    }
    res.json({ passport });
  }),
);

apiRouter.patch(
  '/agents/:id/permissions',
  requireSupervisorAuth,
  requireAdminSupervisor,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      permissions: z.array(permissionScopeSchema),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid permissions array', issues: parsed.error.issues });
      return;
    }

    try {
      const updated = await updateAgentPermissions(
        paramStr(req.params.id),
        parsed.data.permissions,
        `human:${req.supervisor!.supervisorName}`,
      );
      res.json({ agent: updated });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/agents/:id/quarantine',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      reason: z.string().min(3).max(240).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quarantine reason', issues: parsed.error.issues });
      return;
    }
    try {
      const agent = await quarantineAgent({
        agentId: paramStr(req.params.id),
        reason: parsed.data.reason || 'Manual quarantine initiated from Commander Console',
        actorId: `human:${req.supervisor!.supervisorName}`,
      });
      res.json({ agent });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/agents/:id/release',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      note: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid release payload' });
      return;
    }
    try {
      const agent = await releaseAgentFromQuarantine({
        agentId: paramStr(req.params.id),
        actorId: `human:${req.supervisor!.supervisorName}`,
        note: parsed.data.note,
      });
      res.json({ agent });
    } catch (err) {
      res.status(404).json({ error: (err as Error).message });
    }
  }),
);

// ---------------- MISSIONS & SQUAD COLLABORATION ----------------
apiRouter.get(
  '/tasks',
  ah(async (_req: Request, res: Response) => {
    res.json({ tasks: await listTasks() });
  }),
);

apiRouter.get(
  '/tasks/:id',
  ah(async (req: Request, res: Response) => {
    const detail = await getTaskById(paramStr(req.params.id));
    if (!detail) {
      res.status(404).json({ error: 'Mission not found' });
      return;
    }
    res.json(detail);
  }),
);

apiRouter.post(
  '/paradox/ask',
  ah(async (req: Request, res: Response) => {
    const schema = z.object({
      prompt: z.string(),
      injectFaultScenario: z.boolean().optional(),
      requireHumanApproval: z.boolean().optional(),
      stepDelayMs: z.number().min(0).max(5000).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid mission prompt', issues: parsed.error.issues });
      return;
    }

    const resolution = classifyAndParseParadoxPrompt(parsed.data.prompt, {
      injectFaultScenario: parsed.data.injectFaultScenario,
      requireHumanApproval: parsed.data.requireHumanApproval,
    });

    if (resolution.kind === 'invalid') {
      res.status(400).json({ error: resolution.error });
      return;
    }

    if (resolution.kind === 'response') {
      res.status(200).json({
        kind: 'response',
        intent: resolution.intent,
        prompt: resolution.prompt,
        title: resolution.title,
        reply: resolution.reply,
        supportedExamples: resolution.supportedExamples,
        executionMode: getExecutionModeLabel(),
      });
      return;
    }

    try {
      const { plan } = resolution;
      const created = await createAndLaunchTask({
        title: plan.title,
        objective: plan.objective,
        submittedBy: 'Ask Paradox',
        difficulty: plan.difficulty,
        xpReward: plan.xpReward,
        constraints: plan.constraints,
        stepDelayMs: parsed.data.stepDelayMs ?? (config.isServerless ? 120 : 800),
        runAsync: true,
      });
      res.status(201).json({ kind: 'mission', ...created, analysisSummary: plan.analysisSummary });
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/tasks',
  ah(async (req: Request, res: Response) => {
    const schema = z.object({
      title: z.string().min(3).max(120),
      objective: z.string().min(8).max(600),
      submittedBy: z.string().min(2).max(80).optional(),
      difficulty: z.enum(['Standard', 'High-Stakes', 'Critical']).optional(),
      requiredClasses: z.array(agentClassSchema).length(3).optional(),
      completionCriteria: z.array(z.string()).optional(),
      estimatedEffort: z.string().max(120).optional(),
      verificationRequirements: z.string().max(200).optional(),
      xpReward: z.number().int().min(30).max(500).optional(),
      preferredAgentIds: z
        .object({
          research: z.string().optional(),
          budgeting: z.string().optional(),
          verification: z.string().optional(),
        })
        .optional(),
      stepDelayMs: z.number().min(0).max(5000).optional(),
      constraints: z.object({
        maxBudget: z.number().positive().max(1_000_000),
        minAttendees: z.number().int().min(1).max(50_000).default(200),
        minContingencyPct: z.number().min(0).max(60).default(10),
        requiredCategories: z.array(z.string().min(1)).min(1),
        dietaryRequirements: z.array(z.string()).default([]),
        requireHumanApproval: z.boolean().default(false),
        injectFaultScenario: z.boolean().optional(),
        taskTemplate: z
          .enum([
            'campus-event-planner',
            'cloud-cost-optimization',
            'vendor-security-triage',
            'proposal-comparison',
            'custom',
          ])
          .default('campus-event-planner'),
      }),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid mission parameters', issues: parsed.error.issues });
      return;
    }

    try {
      const created = await createAndLaunchTask({
        ...parsed.data,
        stepDelayMs: parsed.data.stepDelayMs ?? (config.isServerless ? 120 : 700),
        runAsync: true,
      });
      res.status(201).json(created);
    } catch (err) {
      res.status(409).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/tasks/:id/pause',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    try {
      const task = await pauseTask(paramStr(req.params.id), req.supervisor!.supervisorName);
      res.json({ task });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/tasks/:id/resume',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    try {
      const task = await resumeTask(paramStr(req.params.id), req.supervisor!.supervisorName);
      res.json({ task });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }),
);

apiRouter.post(
  '/tasks/:id/stop',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim()
        : 'Terminated by Network Commander';
    try {
      const task = await stopTask(paramStr(req.params.id), req.supervisor!.supervisorName, reason);
      res.json({ task });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }),
);

// ---------------- APPROVALS ----------------
apiRouter.get(
  '/approvals',
  ah(async (req: Request, res: Response) => {
    const status =
      req.query.status === 'pending' ||
      req.query.status === 'approved' ||
      req.query.status === 'rejected'
        ? req.query.status
        : undefined;
    res.json({ approvals: await listApprovalRequests(status) });
  }),
);

apiRouter.post(
  '/approvals/:id/decide',
  requireSupervisorAuth,
  ah(async (req: AuthenticatedRequest, res: Response) => {
    const schema = z.object({
      decision: z.enum(['approved', 'rejected']),
      note: z.string().max(240).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval decision', issues: parsed.error.issues });
      return;
    }

    try {
      const approval = await decideApproval(
        paramStr(req.params.id),
        parsed.data.decision,
        req.supervisor!.supervisorName,
        parsed.data.note,
      );
      res.json({ approval });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  }),
);

// ---------------- REPUTATION, RECEIPTS & TIMELINE ----------------
apiRouter.post(
  '/receipts',
  ah(async (req: Request, res: Response) => {
    const schema = z.object({
      agentId: z.string().min(1),
      taskId: z.string().min(1),
      subtaskId: z.string().min(1),
      issuerId: z.string().min(1),
      outputHash: z.string().min(1),
      validationResult: z.enum(['passed', 'failed']),
      summary: z.string().min(3).max(240),
      issuerSignature: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid receipt submission', issues: parsed.error.issues });
      return;
    }

    const outcome = await submitWorkReceipt(parsed.data);
    if (!outcome.accepted) {
      res.status(403).json(outcome);
      return;
    }
    res.status(201).json(outcome);
  }),
);

apiRouter.get(
  '/network',
  ah(async (_req: Request, res: Response) => {
    const [agents, edges, tasks] = await Promise.all([
      listAgents({ includeAdversaries: true }),
      listCollaborationEdges(),
      listTasks(),
    ]);
    const activeTasks = tasks.filter((t) =>
      ['forming_team', 'running', 'paused', 'awaiting_approval'].includes(t.status),
    );
    res.json({
      agents,
      edges,
      tasksCount: tasks.length,
      activeTasksCount: activeTasks.length,
      executionMode: getExecutionModeLabel(),
    });
  }),
);

apiRouter.get(
  '/timeline',
  ah(async (req: Request, res: Response) => {
    const agentId =
      typeof req.query.agentId === 'string' && req.query.agentId ? req.query.agentId : undefined;
    const taskId =
      typeof req.query.taskId === 'string' && req.query.taskId ? req.query.taskId : undefined;
    const category =
      typeof req.query.category === 'string' && req.query.category ? req.query.category : undefined;

    const [reputationEvents, securityEvents, receipts, allAgents] = await Promise.all([
      listReputationEvents({ agentId, taskId, limit: 120 }),
      listSecurityEvents({ agentId, taskId, limit: 120 }),
      listWorkReceipts({ agentId, taskId }),
      listAgents({ includeAdversaries: true }),
    ]);

    type TimelineItem = {
      id: string;
      timestamp: string;
      category: 'contribution' | 'validation' | 'security' | 'reputation' | 'replacement';
      title: string;
      description: string;
      agentId: string | null;
      agentName: string | null;
      taskId: string | null;
      delta: number | null;
      severity: 'info' | 'warning' | 'critical' | 'success';
      evidence: Record<string, unknown>;
    };

    const agentMap = new Map(allAgents.map((a) => [a.id, a.name]));
    const nameOf = (id: string | null) => (id ? agentMap.get(id) || id : null);
    const items: TimelineItem[] = [];

    for (const r of receipts) {
      items.push({
        id: r.id,
        timestamp: r.createdAt,
        category: r.validationResult === 'passed' ? 'contribution' : 'validation',
        title: `Work Receipt Verified (${r.validationResult.toUpperCase()})`,
        description: r.summary,
        agentId: r.agentId,
        agentName: nameOf(r.agentId),
        taskId: r.taskId,
        delta: r.scoreDelta,
        severity: r.validationResult === 'passed' ? 'success' : 'warning',
        evidence: {
          receiptId: r.id,
          issuerId: r.issuerId,
          xpAwarded: r.xpAwarded,
          outputHash: r.outputHash,
          signaturePrefix: r.issuerSignature.slice(0, 24),
        },
      });
    }

    for (const rep of reputationEvents) {
      items.push({
        id: rep.id,
        timestamp: rep.createdAt,
        category: 'reputation',
        title: `Reputation ${rep.delta >= 0 ? 'Increased' : 'Reduced'} (${rep.previousScore} -> ${rep.newScore})`,
        description: `${rep.reason} — ${rep.evidenceSummary}`,
        agentId: rep.agentId,
        agentName: nameOf(rep.agentId),
        taskId: rep.taskId,
        delta: rep.delta,
        severity: rep.delta >= 0 ? 'success' : 'critical',
        evidence: {
          receiptId: rep.receiptId,
          securityEventId: rep.securityEventId,
          previousScore: rep.previousScore,
          newScore: rep.newScore,
        },
      });
    }

    for (const sec of securityEvents) {
      const isReplacement = sec.eventType === 'AGENT_REPLACED';
      items.push({
        id: sec.id,
        timestamp: sec.createdAt,
        category: isReplacement ? 'replacement' : 'security',
        title: `${sec.eventType.replace(/_/g, ' ')}`,
        description: sec.description,
        agentId: sec.agentId,
        agentName: nameOf(sec.agentId),
        taskId: sec.taskId,
        delta: sec.reputationDelta !== 0 ? sec.reputationDelta : null,
        severity: sec.severity,
        evidence: {
          controlTriggered: sec.controlTriggered,
          outcome: sec.outcome,
          targetAgent: nameOf(sec.targetAgentId),
          ...sec.evidence,
        },
      });
    }

    let filtered = items.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    if (category && category !== 'all') {
      filtered = filtered.filter((item) => item.category === category);
    }

    res.json({ events: filtered.slice(0, 150) });
  }),
);

// ---------------- AUDIT CHAIN & CYBER ARENA ----------------
apiRouter.get(
  '/audit',
  ah(async (req: Request, res: Response) => {
    const actorId = typeof req.query.actorId === 'string' ? req.query.actorId : undefined;
    const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;
    const targetId = typeof req.query.targetId === 'string' ? req.query.targetId : undefined;
    const [logs, verification] = await Promise.all([
      listAuditLogs({ actorId, eventType, targetId, limit: 150 }),
      verifyAuditChain(),
    ]);
    res.json({ logs, verification });
  }),
);

apiRouter.get(
  '/audit/verify',
  ah(async (_req: Request, res: Response) => {
    const verification = await verifyAuditChain();
    await appendAuditLog({
      actorId: 'system:auditor',
      eventType: 'AUDIT_CHAIN_VERIFIED',
      summary: `Verified tamper-evident SHA-256 hash chain across ${verification.totalEntries} entries (valid=${verification.valid})`,
      payload: verification,
    });
    res.json({ verification: await verifyAuditChain() });
  }),
);

apiRouter.get(
  '/security/events',
  ah(async (req: Request, res: Response) => {
    const agentId = typeof req.query.agentId === 'string' ? req.query.agentId : undefined;
    const taskId = typeof req.query.taskId === 'string' ? req.query.taskId : undefined;
    res.json({ events: await listSecurityEvents({ agentId, taskId, limit: 100 }) });
  }),
);

apiRouter.post('/security-lab/run/:scenarioId', async (req: Request, res: Response) => {
  const parsed = z
    .enum(['impersonation', 'fake-reviews', 'bad-work'])
    .safeParse(req.params.scenarioId);
  if (!parsed.success) {
    res.status(400).json({ error: 'Unknown Cyber Arena challenge ID' });
    return;
  }

  try {
    const result = await runSecurityScenario(parsed.data);
    res.json({ result });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Keep unmatched /api/* responses strictly JSON rather than falling through to SPA HTML.
apiRouter.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found' });
});
