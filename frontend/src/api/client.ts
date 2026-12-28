import type {
  AgentClass,
  AgentDNA,
  AgentPermissionScope,
  ApprovalRequest,
  AuditEntry,
  CollaborationEdge,
  QuestDifficulty,
  SecurityEvent,
  SecurityLabResult,
  SupervisorSessionInfo,
  TaskConstraints,
  TaskDetailResponse,
  TaskRecord,
  TimelineItem,
  TrustPassport,
} from '../types/trustnet';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = data.code;
    throw err;
  }
  return data as T;
}

export const api = {
  getSession: () => request<SupervisorSessionInfo>('/api/auth/session'),
  login: (passkey: string, supervisorName?: string) =>
    request<{ authenticated: boolean; session: SupervisorSessionInfo['session'] }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passkey, supervisorName }),
    }),
  logout: () => request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),

  getNetwork: () =>
    request<{
      agents: AgentDNA[];
      edges: CollaborationEdge[];
      tasksCount: number;
      activeTasksCount: number;
      executionMode: string;
    }>('/api/network'),

  getAgents: (params?: {
    search?: string;
    capability?: string;
    agentClass?: AgentClass;
    availability?: string;
    minReputation?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set('search', params.search);
    if (params?.capability) qs.set('capability', params.capability);
    if (params?.agentClass) qs.set('agentClass', params.agentClass);
    if (params?.availability) qs.set('availability', params.availability);
    if (typeof params?.minReputation === 'number')
      qs.set('minReputation', String(params.minReputation));
    const query = qs.toString();
    return request<{ agents: AgentDNA[] }>(`/api/agents${query ? `?${query}` : ''}`);
  },

  registerAgent: (body: {
    name: string;
    handle: string;
    owner: string;
    agentClass?: AgentClass;
    roleCategory: 'research' | 'budgeting' | 'verification';
    specialization: string;
    bio: string;
    capabilities: string[];
    permissions: AgentPermissionScope[];
  }) =>
    request<{ agent: AgentDNA }>('/api/agents', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getPassport: (agentId: string) =>
    request<{ passport: TrustPassport }>(`/api/agents/${agentId}/passport`),

  updatePermissions: (agentId: string, permissions: AgentPermissionScope[]) =>
    request<{ agent: AgentDNA }>(`/api/agents/${agentId}/permissions`, {
      method: 'PATCH',
      body: JSON.stringify({ permissions }),
    }),

  quarantineAgent: (agentId: string, reason: string) =>
    request<{ agent: AgentDNA }>(`/api/agents/${agentId}/quarantine`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  releaseAgent: (agentId: string, note?: string) =>
    request<{ agent: AgentDNA }>(`/api/agents/${agentId}/release`, {
      method: 'POST',
      body: JSON.stringify({ note }),
    }),

  getTasks: () => request<{ tasks: TaskRecord[] }>('/api/tasks'),
  getTask: (taskId: string) => request<TaskDetailResponse>(`/api/tasks/${taskId}`),
  askParadox: (payload: {
    prompt: string;
    injectFaultScenario?: boolean;
    requireHumanApproval?: boolean;
    stepDelayMs?: number;
  }) =>
    request<
      | ({ kind?: 'mission' } & TaskDetailResponse & { analysisSummary: string })
      | {
          kind: 'response';
          intent: 'greeting' | 'unsupported';
          prompt: string;
          title: string;
          reply: string;
          supportedExamples: string[];
          executionMode: string;
        }
    >('/api/paradox/ask', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createTask: (payload: {
    title: string;
    objective: string;
    submittedBy?: string;
    difficulty?: QuestDifficulty;
    requiredClasses?: AgentClass[];
    xpReward?: number;
    preferredAgentIds?: { research?: string; budgeting?: string; verification?: string };
    stepDelayMs?: number;
    constraints: TaskConstraints;
  }) =>
    request<TaskDetailResponse>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  pauseTask: (taskId: string) =>
    request<{ task: TaskRecord }>(`/api/tasks/${taskId}/pause`, { method: 'POST' }),
  resumeTask: (taskId: string) =>
    request<{ task: TaskRecord }>(`/api/tasks/${taskId}/resume`, { method: 'POST' }),
  stopTask: (taskId: string, reason?: string) =>
    request<{ task: TaskRecord }>(`/api/tasks/${taskId}/stop`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getApprovals: (status?: 'pending' | 'approved' | 'rejected') =>
    request<{ approvals: ApprovalRequest[] }>(`/api/approvals${status ? `?status=${status}` : ''}`),
  decideApproval: (approvalId: string, decision: 'approved' | 'rejected', note?: string) =>
    request<{ approval: ApprovalRequest }>(`/api/approvals/${approvalId}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    }),

  getTimeline: (params?: { agentId?: string; taskId?: string; category?: string }) => {
    const qs = new URLSearchParams();
    if (params?.agentId) qs.set('agentId', params.agentId);
    if (params?.taskId) qs.set('taskId', params.taskId);
    if (params?.category) qs.set('category', params.category);
    const q = qs.toString();
    return request<{ events: TimelineItem[] }>(`/api/timeline${q ? `?${q}` : ''}`);
  },

  getSecurityEvents: () => request<{ events: SecurityEvent[] }>('/api/security/events'),

  getAudit: () =>
    request<{
      logs: AuditEntry[];
      verification: {
        valid: boolean;
        totalEntries: number;
        headHash: string;
        brokenAtSeq?: number;
        reason?: string;
      };
    }>('/api/audit'),

  verifyAudit: () =>
    request<{
      verification: {
        valid: boolean;
        totalEntries: number;
        headHash: string;
        brokenAtSeq?: number;
        reason?: string;
      };
    }>('/api/audit/verify'),

  runSecurityLabScenario: (scenarioId: 'impersonation' | 'fake-reviews' | 'bad-work') =>
    request<{ result: SecurityLabResult }>(`/api/security-lab/run/${scenarioId}`, {
      method: 'POST',
    }),
};
