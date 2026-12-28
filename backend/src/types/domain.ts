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

export interface AgentPrivateRecord extends AgentDNA {
  privateKeyPem: string;
  apiToken: string;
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

export type QuestDifficulty = 'Standard' | 'High-Stakes' | 'Critical';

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

export type MessageKind =
  | 'delegation'
  | 'proposal'
  | 'validation'
  | 'security_alert'
  | 'handoff'
  | 'human_control'
  | 'final_synthesis';

export interface MessageRecord {
  id: string;
  taskId: string;
  subtaskId: string | null;
  senderId: string;
  senderName: string;
  recipientId: string | null;
  kind: MessageKind;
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

export type AchievementBadgeKey =
  | 'first_mission_completed'
  | 'reliable_teammate'
  | 'security_sentinel'
  | 'accuracy_specialist'
  | 'trusted_collaborator'
  | 'resilient_squad';

export interface AchievementRecord {
  id: string;
  agentId: string;
  badgeKey: AchievementBadgeKey;
  title: string;
  description: string;
  evidenceType: 'receipt' | 'security_event' | 'reputation_event';
  evidenceId: string;
  evidenceSummary: string;
  taskId: string | null;
  unlockedAt: string;
}

export type SecuritySeverity = 'info' | 'warning' | 'critical';

export type SecurityEventType =
  | 'IMPERSONATION_ATTEMPT'
  | 'PERMISSION_VIOLATION'
  | 'SELF_ISSUED_RECEIPT'
  | 'FABRICATED_RECEIPT'
  | 'DUPLICATE_RECEIPT'
  | 'VALIDATION_FAILED'
  | 'AGENT_ACCESS_REVOKED'
  | 'AGENT_QUARANTINED'
  | 'AGENT_RELEASED'
  | 'AGENT_REPLACED'
  | 'HUMAN_APPROVAL_REQUESTED'
  | 'HUMAN_CONTROL_ENFORCED';

export interface SecurityEvent {
  id: string;
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  agentId: string | null;
  targetAgentId: string | null;
  taskId: string | null;
  subtaskId: string | null;
  controlTriggered: string;
  outcome: 'blocked' | 'quarantined' | 'replaced' | 'approved' | 'enforced';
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
