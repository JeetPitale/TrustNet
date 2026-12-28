export type AgentAvailability = 'available' | 'busy' | 'offline' | 'quarantined';

export type AgentWorkflowState =
  | 'idle'
  | 'searching'
  | 'analyzing'
  | 'invited'
  | 'traveling'
  | 'working'
  | 'verifying'
  | 'completed'
  | 'quarantined'
  | 'unavailable';

export type StationId =
  | 'paradox-hq'
  | 'research-lab'
  | 'analytics-center'
  | 'security-lab';

export type MissionPhase =
  | 'analyzing'
  | 'discovering'
  | 'summoning'
  | 'collaborating'
  | 'verifying'
  | 'synthesizing'
  | 'completed'
  | 'stopped'
  | 'failed';

export type AgentPermissionScope =
  | 'task:read'
  | 'research:execute'
  | 'budget:propose'
  | 'validation:certify'
  | 'approval:request'
  | 'security:probe';

export type AgentRoleCategory = 'research' | 'budgeting' | 'verification' | 'adversary';

export type AgentClass = 'Scout' | 'Architect' | 'Engineer' | 'Guardian' | 'Analyst';

export type AgentRank = 'Recruit' | 'Specialist' | 'Elite' | 'Sentinel' | 'Legend';

export type WorldDistrictId = 'guild' | 'missions' | 'command' | 'vault' | 'arena';

export type QuestDifficulty = 'Standard' | 'High-Stakes' | 'Critical';

export interface SkillNode {
  id: string;
  name: string;
  tier: 1 | 2 | 3;
  unlocked: boolean;
  requirement: string;
  description: string;
}

export interface AgentDNA {
  id: string;
  did: string;
  name: string;
  handle: string;
  avatarSeed: string;
  accentHex: string;
  owner: string;
  agentClass: AgentClass;
  roleCategory: AgentRoleCategory;
  specialization: string;
  bio: string;
  capabilities: string[];
  permissions: AgentPermissionScope[];
  skillTree: SkillNode[];
  availability: AgentAvailability;
  reputation: number;
  xp: number;
  rank: AgentRank;
  tasksCompleted: number;
  tasksFailed: number;
  publicKeyPem: string;
  keyFingerprint: string;
  currentTaskId: string | null;
  currentDistrict: WorldDistrictId;
  homeStation: StationId;
  currentStation: StationId;
  workflowState: AgentWorkflowState;
  isQuarantined: boolean;
  quarantineReason: string | null;
  isSyntheticAdversary: boolean;
  createdAt: string;
  updatedAt: string;
}

export type TaskStatus =
  | 'queued'
  | 'forming_team'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'completed'
  | 'stopped'
  | 'failed';

export type SubtaskStage = 'research' | 'budgeting' | 'verification';
export type SubtaskStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed_validation'
  | 'reassigned'
  | 'cancelled';

export interface TaskConstraints {
  maxBudget: number;
  minAttendees: number;
  minContingencyPct: number;
  requiredCategories: string[];
  dietaryRequirements: string[];
  requireHumanApproval: boolean;
  injectFaultScenario?: boolean;
  comparisonProposals?: [string, string];
  comparisonCriteria?: string[];
  taskTemplate:
    | 'campus-event-planner'
    | 'cloud-cost-optimization'
    | 'vendor-security-triage'
    | 'proposal-comparison'
    | 'custom';
}

export interface TaskRecord {
  id: string;
  title: string;
  objective: string;
  submittedBy: string;
  status: TaskStatus;
  coordinatorId: string;
  missionPhase: MissionPhase;
  paradoxSummary: string | null;
  difficulty: QuestDifficulty;
  requiredClasses: AgentClass[];
  completionCriteria: string[];
  estimatedEffort: string;
  verificationRequirements: string;
  xpReward: number;
  constraints: TaskConstraints;
  selectedAgentIds: string[];
  progressPct: number;
  executionMode: string;
  finalResult: Record<string, unknown> | null;
  errorSummary: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface SubtaskRecord {
  id: string;
  taskId: string;
  stage: SubtaskStage;
  title: string;
  missionRole: string;
  requiredClass: AgentClass;
  assignedAgentId: string | null;
  previousAgentId: string | null;
  dependsOn: SubtaskStage[];
  requiredCapability: string;
  requiredPermission: AgentPermissionScope;
  status: SubtaskStatus;
  accessRevoked: boolean;
  inputPayload: Record<string, unknown> | null;
  outputPayload: Record<string, unknown> | null;
  decisionSummary: string | null;
  validationStatus: 'pending' | 'passed' | 'failed';
  validationNotes: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface MessageRecord {
  id: string;
  taskId: string;
  subtaskId: string | null;
  senderId: string;
  senderName: string;
  recipientId: string | null;
  kind:
    | 'delegation'
    | 'proposal'
    | 'validation'
    | 'security_alert'
    | 'handoff'
    | 'human_control'
    | 'final_synthesis';
  summary: string;
  payload: Record<string, unknown>;
  signature: string;
  signatureValid: boolean;
  executionMode: string;
  createdAt: string;
}

export interface WorkReceipt {
  id: string;
  receiptKey: string;
  agentId: string;
  taskId: string;
  subtaskId: string;
  issuerId: string;
  outputHash: string;
  validationResult: 'passed' | 'failed';
  scoreDelta: number;
  xpAwarded: number;
  summary: string;
  issuerSignature: string;
  verified: boolean;
  createdAt: string;
}

export interface ReputationEvent {
  id: string;
  agentId: string;
  taskId: string | null;
  receiptId: string | null;
  securityEventId: string | null;
  previousScore: number;
  delta: number;
  newScore: number;
  reason: string;
  evidenceSummary: string;
  createdAt: string;
}

export interface XpEvent {
  id: string;
  agentId: string;
  taskId: string | null;
  receiptId: string;
  previousXp: number;
  deltaXp: number;
  newXp: number;
  previousRank: AgentRank;
  newRank: AgentRank;
  reason: string;
  createdAt: string;
}

export interface AchievementRecord {
  id: string;
  agentId: string;
  badgeKey: string;
  title: string;
  description: string;
  evidenceType: 'receipt' | 'security_event' | 'reputation_event';
  evidenceId: string;
  evidenceSummary: string;
  taskId: string | null;
  unlockedAt: string;
}

export interface SecurityEvent {
  id: string;
  eventType: string;
  severity: 'info' | 'warning' | 'critical';
  agentId: string | null;
  targetAgentId: string | null;
  taskId: string | null;
  subtaskId: string | null;
  controlTriggered: string;
  outcome: string;
  description: string;
  evidence: Record<string, unknown>;
  reputationDelta: number;
  createdAt: string;
}

export interface AuditEntry {
  seq: number;
  id: string;
  timestamp: string;
  actorId: string;
  eventType: string;
  targetId: string | null;
  summary: string;
  payloadJson: string;
  prevHash: string;
  entryHash: string;
}

export interface ApprovalRequest {
  id: string;
  taskId: string;
  subtaskId: string;
  requestedByAgentId: string;
  actionType: string;
  summary: string;
  details: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected';
  decidedBy: string | null;
  decisionNote: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface CollaborationEdge {
  sourceId: string;
  targetId: string;
  taskId: string;
  taskTitle: string;
  weight: number;
  active: boolean;
  blocked: boolean;
  lastActivityAt: string;
}

export interface TrustPassport {
  agent: AgentDNA;
  reputationHistory: ReputationEvent[];
  xpHistory: XpEvent[];
  achievements: AchievementRecord[];
  recentReceipts: WorkReceipt[];
  securityIncidents: SecurityEvent[];
  recentTasks: Array<{
    taskId: string;
    title: string;
    stage: SubtaskStage;
    missionRole: string;
    status: SubtaskStatus;
    validationStatus: string;
    completedAt: string | null;
  }>;
}

export interface TaskDetailResponse {
  task: TaskRecord;
  subtasks: SubtaskRecord[];
  messages: MessageRecord[];
  approvals: ApprovalRequest[];
}

export interface TimelineItem {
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
}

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
  scenarioId: 'impersonation' | 'fake-reviews' | 'bad-work';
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
  replacementAgent?: {
    id: string;
    name: string;
    agentClass: string;
    reputation: number;
  } | null;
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

export interface SupervisorSessionInfo {
  authenticated: boolean;
  session: {
    supervisorName: string;
    role: string;
    expiresAt: string;
  } | null;
  demoPasskeyHint?: string;
}

export interface NetworkPulse {
  id: string;
  fromId: string;
  toId: string;
  kind: string;
  color: 'cyan' | 'emerald' | 'crimson' | 'amber' | 'violet';
  createdAt: number;
}
