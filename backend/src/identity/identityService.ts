import crypto from 'node:crypto';
import { getDb } from '../db/database.js';
import { appendAuditLog, canonicalJson } from '../audit/auditService.js';
import { eventBus } from '../events/eventBus.js';
import {
  buildSkillTree,
  computeRankForXp,
  defaultDistrictForClass,
} from '../reputation/progressionService.js';
import type {
  AgentAvailability,
  AgentClass,
  AgentDNA,
  AgentPermissionScope,
  AgentPrivateRecord,
  AgentRank,
  AgentRoleCategory,
  AgentWorkflowState,
  SkillNode,
  StationId,
  WorldDistrictId,
} from '../types/domain.js';

interface AgentRow {
  id: string;
  did: string;
  name: string;
  handle: string;
  avatar_seed: string;
  accent_hex: string;
  owner: string;
  agent_class: string;
  role_category: string;
  specialization: string;
  bio: string;
  capabilities_json: string;
  permissions_json: string;
  skill_tree_json: string;
  availability: string;
  reputation: number;
  xp: number;
  rank: string;
  tasks_completed: number;
  tasks_failed: number;
  public_key_pem: string;
  private_key_pem: string;
  key_fingerprint: string;
  api_token: string;
  current_task_id: string | null;
  current_district: string;
  home_station: string;
  current_station: string;
  workflow_state: string;
  is_quarantined: number;
  quarantine_reason: string | null;
  is_synthetic_adversary: number;
  created_at: string;
  updated_at: string;
}

export function defaultHomeStation(id: string, agentClass: AgentClass, isAdversary: boolean): StationId {
  if (id === 'agent-paradox') return 'paradox-hq';
  if (isAdversary || agentClass === 'Guardian') return 'security-lab';
  if (agentClass === 'Analyst' || agentClass === 'Engineer') return 'analytics-center';
  return 'research-lab';
}

function rowToPrivateAgent(row: AgentRow): AgentPrivateRecord {
  const agentClass = (row.agent_class || 'Scout') as AgentClass;
  const xp = Number(row.xp || 0);
  const tasksCompleted = Number(row.tasks_completed || 0);
  const parsedTree = row.skill_tree_json ? (JSON.parse(row.skill_tree_json) as SkillNode[]) : [];
  const skillTree =
    parsedTree.length > 0 ? parsedTree : buildSkillTree(agentClass, tasksCompleted, xp);

  const isAdversary = Boolean(row.is_synthetic_adversary);
  const homeStation = (row.home_station ||
    defaultHomeStation(row.id, agentClass, isAdversary)) as StationId;

  return {
    id: row.id,
    did: row.did,
    name: row.name,
    handle: row.handle,
    avatarSeed: row.avatar_seed,
    accentHex: row.accent_hex,
    owner: row.owner,
    agentClass,
    roleCategory: row.role_category as AgentRoleCategory,
    specialization: row.specialization,
    bio: row.bio,
    capabilities: JSON.parse(row.capabilities_json) as string[],
    permissions: JSON.parse(row.permissions_json) as AgentPermissionScope[],
    skillTree,
    availability: row.availability as AgentAvailability,
    reputation: Number(row.reputation),
    xp,
    rank: (row.rank || computeRankForXp(xp)) as AgentRank,
    tasksCompleted,
    tasksFailed: Number(row.tasks_failed),
    publicKeyPem: row.public_key_pem,
    privateKeyPem: row.private_key_pem,
    keyFingerprint: row.key_fingerprint,
    apiToken: row.api_token,
    currentTaskId: row.current_task_id,
    currentDistrict: (row.current_district || 'guild') as WorldDistrictId,
    homeStation,
    currentStation: (row.current_station || homeStation) as StationId,
    workflowState: (row.workflow_state || (row.is_quarantined ? 'quarantined' : 'idle')) as AgentWorkflowState,
    isQuarantined: Boolean(row.is_quarantined),
    quarantineReason: row.quarantine_reason,
    isSyntheticAdversary: isAdversary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toPublicAgent(agent: AgentPrivateRecord): AgentDNA {
  const { privateKeyPem: _pk, apiToken: _tok, ...publicDna } = agent;
  return publicDna;
}

export function generateEd25519Identity(slug: string): {
  did: string;
  publicKeyPem: string;
  privateKeyPem: string;
  keyFingerprint: string;
  apiToken: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  const keyFingerprint = crypto.createHash('sha256').update(publicKey).digest('hex').slice(0, 24);
  const did = `did:trustnet:agent:${slug}:${keyFingerprint.slice(0, 10)}`;
  const apiToken = `tn_agt_${crypto.randomBytes(24).toString('hex')}`;
  return { did, publicKeyPem: publicKey, privateKeyPem: privateKey, keyFingerprint, apiToken };
}

export function inferAgentClass(roleCategory: AgentRoleCategory): AgentClass {
  if (roleCategory === 'research') return 'Scout';
  if (roleCategory === 'budgeting') return 'Analyst';
  if (roleCategory === 'verification') return 'Guardian';
  return 'Scout';
}

export async function registerAgent(input: {
  id?: string;
  name: string;
  handle: string;
  avatarSeed?: string;
  accentHex?: string;
  owner: string;
  agentClass?: AgentClass;
  roleCategory: AgentRoleCategory;
  specialization: string;
  bio: string;
  capabilities: string[];
  permissions: AgentPermissionScope[];
  availability?: AgentAvailability;
  reputation?: number;
  xp?: number;
  isSyntheticAdversary?: boolean;
  actorId?: string;
}): Promise<AgentDNA> {
  const db = await getDb();
  const slug = input.handle.toLowerCase().replace(/[^a-z0-9-]/g, '-');
  const id = input.id || `agent-${slug}`;
  const existing = await getAgentPrivateById(id);
  if (existing) {
    return toPublicAgent(existing);
  }

  const keys = generateEd25519Identity(slug);
  const now = new Date().toISOString();
  const availability = input.availability || 'available';
  const reputation = Math.min(100, Math.max(0, input.reputation ?? 75));
  const agentClass = input.agentClass || inferAgentClass(input.roleCategory);
  const xp = Math.max(0, Math.round(input.xp ?? 0));
  const rank = computeRankForXp(xp);
  const skillTree = buildSkillTree(agentClass, 0, xp);
  const district = defaultDistrictForClass(
    agentClass,
    false,
    availability === 'busy',
    Boolean(input.isSyntheticAdversary),
  );

  const homeStation = defaultHomeStation(id, agentClass, Boolean(input.isSyntheticAdversary));

  await db.run(
    `INSERT INTO agents (
      id, did, name, handle, avatar_seed, accent_hex, owner, agent_class, role_category,
      specialization, bio, capabilities_json, permissions_json, skill_tree_json, availability,
      reputation, xp, rank, tasks_completed, tasks_failed, public_key_pem, private_key_pem,
      key_fingerprint, api_token, current_task_id, current_district, home_station,
      current_station, workflow_state, is_quarantined, quarantine_reason,
      is_synthetic_adversary, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 0, NULL, ?, ?, ?)`,
    id,
    keys.did,
    input.name,
    input.handle,
    input.avatarSeed || id,
    input.accentHex || '#22D3EE',
    input.owner,
    agentClass,
    input.roleCategory,
    input.specialization,
    input.bio,
    JSON.stringify(input.capabilities),
    JSON.stringify(input.permissions),
    JSON.stringify(skillTree),
    availability,
    reputation,
    xp,
    rank,
    keys.publicKeyPem,
    keys.privateKeyPem,
    keys.keyFingerprint,
    keys.apiToken,
    district,
    homeStation,
    homeStation,
    availability === 'busy' ? 'working' : 'idle',
    input.isSyntheticAdversary ? 1 : 0,
    now,
    now,
  );

  await appendAuditLog({
    actorId: input.actorId || 'system:registrar',
    eventType: 'AGENT_REGISTERED',
    targetId: id,
    summary: `Registered ${agentClass} agent ${input.name} (${keys.did}) at rank ${rank}`,
    payload: {
      did: keys.did,
      agentClass,
      roleCategory: input.roleCategory,
      capabilities: input.capabilities,
      permissions: input.permissions,
      reputation,
      xp,
      rank,
    },
  });

  const created = (await getAgentById(id))!;
  eventBus.publish('agent:updated', { agent: created });
  return created;
}

export async function getAgentPrivateById(id: string): Promise<AgentPrivateRecord | null> {
  const db = await getDb();
  const row = await db.get<AgentRow>('SELECT * FROM agents WHERE id = ?', id);
  return row ? rowToPrivateAgent(row) : null;
}

export async function getAgentPrivateByToken(token: string): Promise<AgentPrivateRecord | null> {
  const db = await getDb();
  const row = await db.get<AgentRow>('SELECT * FROM agents WHERE api_token = ?', token);
  return row ? rowToPrivateAgent(row) : null;
}

export async function getAgentById(id: string): Promise<AgentDNA | null> {
  const rec = await getAgentPrivateById(id);
  return rec ? toPublicAgent(rec) : null;
}

export async function listAgents(filters?: {
  search?: string;
  capability?: string;
  agentClass?: AgentClass;
  availability?: AgentAvailability;
  minReputation?: number;
  includeAdversaries?: boolean;
}): Promise<AgentDNA[]> {
  const db = await getDb();
  const rows = await db.all<AgentRow>(
    'SELECT * FROM agents ORDER BY reputation DESC, xp DESC, name ASC',
  );
  let agents = rows.map((row) => toPublicAgent(rowToPrivateAgent(row)));

  if (filters?.includeAdversaries === false) {
    agents = agents.filter((a) => !a.isSyntheticAdversary);
  }
  if (filters?.agentClass) {
    agents = agents.filter((a) => a.agentClass === filters.agentClass);
  }
  if (filters?.availability) {
    agents = agents.filter((a) => a.availability === filters.availability);
  }
  if (typeof filters?.minReputation === 'number') {
    agents = agents.filter((a) => a.reputation >= filters.minReputation!);
  }
  if (filters?.capability) {
    const cap = filters.capability.toLowerCase();
    agents = agents.filter((a) => a.capabilities.some((c) => c.toLowerCase().includes(cap)));
  }
  if (filters?.search) {
    const q = filters.search.toLowerCase();
    agents = agents.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.agentClass.toLowerCase().includes(q) ||
        a.rank.toLowerCase().includes(q) ||
        a.specialization.toLowerCase().includes(q) ||
        a.did.toLowerCase().includes(q) ||
        a.capabilities.some((c) => c.toLowerCase().includes(q)),
    );
  }
  return agents;
}

export async function discoverQualifiedAgents(criteria: {
  requiredCapability?: string;
  requiredPermission?: AgentPermissionScope;
  agentClass?: AgentClass;
  roleCategory?: AgentRoleCategory;
  minReputation?: number;
  excludeAgentIds?: string[];
  allowBusy?: boolean;
  includeSyntheticAdversaries?: boolean;
}): Promise<AgentDNA[]> {
  const excluded = new Set(criteria.excludeAgentIds || []);
  const all = await listAgents({
    includeAdversaries: criteria.includeSyntheticAdversaries ?? false,
  });

  return all
    .filter((agent) => {
      if (agent.id === 'agent-paradox') return false;
      if (excluded.has(agent.id)) return false;
      if (agent.isQuarantined) return false;
      if (agent.availability === 'offline' || agent.availability === 'quarantined') return false;
      if (!criteria.allowBusy && agent.availability === 'busy') return false;
      if (typeof criteria.minReputation === 'number' && agent.reputation < criteria.minReputation) {
        return false;
      }
      if (criteria.agentClass && agent.agentClass !== criteria.agentClass) return false;
      if (criteria.roleCategory && agent.roleCategory !== criteria.roleCategory) return false;
      if (
        criteria.requiredCapability &&
        !agent.capabilities.some(
          (c) => c.toLowerCase() === criteria.requiredCapability!.toLowerCase(),
        )
      ) {
        return false;
      }
      if (
        criteria.requiredPermission &&
        !agent.permissions.includes(criteria.requiredPermission)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.reputation - a.reputation);
}

export async function signAgentPayload(agentId: string, payload: unknown): Promise<string> {
  const agent = await getAgentPrivateById(agentId);
  if (!agent) {
    throw new Error(`Cannot sign payload: unknown agent ${agentId}`);
  }
  const data = Buffer.from(canonicalJson(payload), 'utf8');
  return crypto.sign(null, data, agent.privateKeyPem).toString('base64');
}

export async function verifyAgentSignature(
  claimedAgentId: string,
  payload: unknown,
  signatureBase64: string,
): Promise<{ valid: boolean; reason?: string }> {
  const agent = await getAgentPrivateById(claimedAgentId);
  if (!agent) {
    return { valid: false, reason: `Unknown agent identity ${claimedAgentId}` };
  }
  try {
    const data = Buffer.from(canonicalJson(payload), 'utf8');
    const sig = Buffer.from(signatureBase64, 'base64');
    const ok = crypto.verify(null, data, agent.publicKeyPem, sig);
    if (!ok) {
      return {
        valid: false,
        reason: `Ed25519 signature verification failed against public key ${agent.keyFingerprint}`,
      };
    }
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      reason: `Malformed signature payload: ${(err as Error).message}`,
    };
  }
}

export async function setAgentMissionState(
  agentId: string,
  availability: AgentAvailability,
  currentTaskId: string | null,
  options?: {
    currentStation?: StationId;
    workflowState?: AgentWorkflowState;
  },
): Promise<AgentDNA | null> {
  const db = await getDb();
  const current = await getAgentPrivateById(agentId);
  if (!current) return null;
  const effectiveAvailability = current.isQuarantined ? 'quarantined' : availability;
  const district = defaultDistrictForClass(
    current.agentClass,
    current.isQuarantined,
    effectiveAvailability === 'busy',
    current.isSyntheticAdversary,
  );
  const nextStation = current.isQuarantined
    ? 'security-lab'
    : options?.currentStation || current.currentStation;
  const nextWorkflow = current.isQuarantined
    ? 'quarantined'
    : options?.workflowState || (effectiveAvailability === 'busy' ? 'working' : 'idle');
  const now = new Date().toISOString();

  const stationChanged = nextStation !== current.currentStation;

  await db.run(
    `UPDATE agents
     SET availability = ?, current_task_id = ?, current_district = ?,
         current_station = ?, workflow_state = ?, updated_at = ?
     WHERE id = ?`,
    effectiveAvailability,
    currentTaskId,
    district,
    nextStation,
    nextWorkflow,
    now,
    agentId,
  );

  const updated = (await getAgentById(agentId))!;
  if (stationChanged) {
    eventBus.publish('agent:teleport', {
      agentId,
      agentName: updated.name,
      fromStation: current.currentStation,
      toStation: nextStation,
      workflowState: nextWorkflow,
      taskId: currentTaskId,
    });
  }
  eventBus.publish('agent:updated', { agent: updated });
  return updated;
}

export async function updateAgentPermissions(
  agentId: string,
  permissions: AgentPermissionScope[],
  actorId: string,
): Promise<AgentDNA> {
  const db = await getDb();
  const agent = await getAgentById(agentId);
  if (!agent) {
    throw new Error(`Agent ${agentId} not found`);
  }
  const uniquePerms = Array.from(new Set(permissions));
  const now = new Date().toISOString();

  await db.run(
    `UPDATE agents SET permissions_json = ?, updated_at = ? WHERE id = ?`,
    JSON.stringify(uniquePerms),
    now,
    agentId,
  );

  await appendAuditLog({
    actorId,
    eventType: 'PERMISSIONS_UPDATED',
    targetId: agentId,
    summary: `Commander ${actorId} updated scoped permissions for ${agent.name}`,
    payload: { previous: agent.permissions, updated: uniquePerms },
  });

  const updated = (await getAgentById(agentId))!;
  eventBus.publish('agent:updated', { agent: updated });
  return updated;
}

export async function incrementAgentTaskCounter(agentId: string, succeeded: boolean): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const agent = await getAgentPrivateById(agentId);
  if (!agent) return;

  if (succeeded) {
    const nextCompleted = agent.tasksCompleted + 1;
    const nextTree = buildSkillTree(agent.agentClass, nextCompleted, agent.xp);
    await db.run(
      `UPDATE agents
       SET tasks_completed = ?, skill_tree_json = ?, updated_at = ?
       WHERE id = ?`,
      nextCompleted,
      JSON.stringify(nextTree),
      now,
      agentId,
    );
  } else {
    await db.run(
      `UPDATE agents SET tasks_failed = tasks_failed + 1, updated_at = ? WHERE id = ?`,
      now,
      agentId,
    );
  }
  const updated = await getAgentById(agentId);
  if (updated) {
    eventBus.publish('agent:updated', { agent: updated });
  }
}
