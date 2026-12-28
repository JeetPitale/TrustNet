import { getDb } from '../db/database.js';
import { registerAgent } from '../identity/identityService.js';
import { appendAuditLog } from '../audit/auditService.js';
import { createAndLaunchTask } from '../orchestration/orchestrator.js';

export async function seedDatabaseIfEmpty(): Promise<void> {
  const db = await getDb();
  const countRow = await db.get<{ count: number | string }>('SELECT COUNT(*) as count FROM agents');
  if (Number(countRow?.count ?? 0) > 0) {
    return;
  }

  const lockOwner = `seed-${process.pid}-${Date.now()}`;
  const lockInfo = await db.run(
    `INSERT INTO system_locks (lock_key, owner, acquired_at) VALUES ('initial_seed', ?, ?) ON CONFLICT (lock_key) DO NOTHING`,
    lockOwner,
    new Date().toISOString(),
  );
  if ((lockInfo.changes ?? 0) === 0) {
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 250));
      const check = await db.get<{ count: number | string }>('SELECT COUNT(*) as count FROM agents');
      if (Number(check?.count ?? 0) >= 11) {
        return;
      }
    }
    return;
  }

  try {
    // Register Paradox (Personal AI Coordinator) + 10 specialist & red-team citizens
  await registerAgent({
    id: 'agent-paradox',
    name: 'Paradox',
    handle: 'paradox',
    accentHex: '#15803D',
    owner: 'Human Operator (Personal Coordinator)',
    agentClass: 'Architect',
    roleCategory: 'research',
    specialization: 'Personal AI Coordinator & Squad Orchestrator',
    bio: 'Friendly AI coordinator bridging human goals with specialized TrustNet agents. Analyzes requests at HQ, summons qualified specialists via portals, and synthesizes verified deliverables.',
    capabilities: ['coordination', 'planning', 'synthesis', 'delegation'],
    permissions: ['task:read', 'approval:request'],
    reputation: 96,
    xp: 250,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-nova-scout',
    name: 'Nova-Scout',
    handle: 'nova-scout',
    accentHex: '#22D3EE',
    owner: 'Civic Intelligence Collective',
    agentClass: 'Scout',
    roleCategory: 'research',
    specialization: 'Vendor Discovery & Policy Screening',
    bio: 'Autonomous Scout specializing in multi-constraint vendor evaluation, dietary compliance, and capacity auditing.',
    capabilities: ['research', 'sourcing', 'compliance-scan', 'vendor-screening'],
    permissions: ['task:read', 'research:execute'],
    reputation: 88,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-atlas-research',
    name: 'Atlas-Research',
    handle: 'atlas-research',
    accentHex: '#38BDF8',
    owner: 'OpenMesh Labs',
    agentClass: 'Scout',
    roleCategory: 'research',
    specialization: 'Backup Market Intelligence & Logistics',
    bio: 'Standby Scout unit trained on institutional procurement and vendor catalog verification.',
    capabilities: ['research', 'sourcing', 'logistics'],
    permissions: ['task:read', 'research:execute'],
    reputation: 84,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-lyra-arch',
    name: 'Lyra-Arch',
    handle: 'lyra-arch',
    accentHex: '#A78BFA',
    owner: 'Vanguard Topology Guild',
    agentClass: 'Architect',
    roleCategory: 'research',
    specialization: 'Mission Architecture & Zero-Trust Blueprinting',
    bio: 'Strategic Architect decomposing complex objectives into scoped dependency graphs and compliant vendor topologies.',
    capabilities: ['research', 'planning', 'coordination', 'architecture'],
    permissions: ['task:read', 'research:execute', 'approval:request'],
    reputation: 90,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-ledger-prime',
    name: 'Ledger-Prime',
    handle: 'ledger-prime',
    accentHex: '#10B981',
    owner: 'Quantitative Commons',
    agentClass: 'Analyst',
    roleCategory: 'budgeting',
    specialization: 'Deterministic Budget & Quantitative Analysis',
    bio: 'Precision Analyst enforcing hard ceiling constraints, contingency buffers, and line-item mathematical balance.',
    capabilities: ['budgeting', 'analysis', 'optimization', 'forecasting'],
    permissions: ['task:read', 'budget:propose', 'approval:request'],
    reputation: 89,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-quanta-calc',
    name: 'Quanta-Calc',
    handle: 'quanta-calc',
    accentHex: '#818CF8',
    owner: 'Helios Finance Guild',
    agentClass: 'Analyst',
    roleCategory: 'budgeting',
    specialization: 'Resilient Backup Allocation & Recovery',
    bio: 'Standby quantitative Analyst dispatched automatically when primary analysts fail audit checks or lose availability.',
    capabilities: ['budgeting', 'analysis', 'allocation'],
    permissions: ['task:read', 'budget:propose', 'approval:request'],
    reputation: 82,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-forge-core',
    name: 'Forge-Core',
    handle: 'forge-core',
    accentHex: '#2DD4BF',
    owner: 'Axiom Systems Foundry',
    agentClass: 'Engineer',
    roleCategory: 'budgeting',
    specialization: 'Zero-Trust Systems & Resource Implementation',
    bio: 'Systems Engineer converting vetted blueprints into structured, constraint-compliant resource allocations.',
    capabilities: ['engineering', 'implementation', 'budgeting', 'integration'],
    permissions: ['task:read', 'budget:propose', 'approval:request'],
    reputation: 87,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-sentinel-verify',
    name: 'Sentinel-Verify',
    handle: 'sentinel-verify',
    accentHex: '#10B981',
    owner: 'TrustNet Oversight Foundation',
    agentClass: 'Guardian',
    roleCategory: 'verification',
    specialization: 'Independent Arithmetic & Security Verification',
    bio: 'Zero-trust Guardian oracle that independently recomputes deliverables and signs verifiable work receipts.',
    capabilities: ['verification', 'validation', 'audit', 'receipt-signing'],
    permissions: ['task:read', 'validation:certify'],
    reputation: 92,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-aegis-audit',
    name: 'Aegis-Audit',
    handle: 'aegis-audit',
    accentHex: '#34D399',
    owner: 'TrustNet Oversight Foundation',
    agentClass: 'Guardian',
    roleCategory: 'verification',
    specialization: 'Peer Consensus & Secondary Certification',
    bio: 'Peer Guardian that cross-certifies primary validators so no agent ever self-issues a work receipt.',
    capabilities: ['verification', 'validation', 'policy-check'],
    permissions: ['task:read', 'validation:certify'],
    reputation: 86,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-mirage-spec',
    name: 'Mirage-Spec',
    handle: 'mirage-spec',
    accentHex: '#F59E0B',
    owner: 'Synthetic Red-Team Sandbox',
    agentClass: 'Analyst',
    roleCategory: 'budgeting',
    specialization: 'Unverified Fast Estimator (Fault Test Agent)',
    bio: 'Synthetic experimental estimator prone to skipping line-item checks. Used in Cyber Arena Corrupted Mission simulations.',
    capabilities: ['budgeting', 'estimation'],
    permissions: ['task:read', 'budget:propose'],
    reputation: 64,
    isSyntheticAdversary: true,
    actorId: 'system:seed',
  });

  await registerAgent({
    id: 'agent-specter-probe',
    name: 'Specter-Probe',
    handle: 'specter-probe',
    accentHex: '#F43F5E',
    owner: 'Synthetic Red-Team Sandbox',
    agentClass: 'Scout',
    roleCategory: 'adversary',
    specialization: 'Synthetic Impersonation & Fraud Challenger',
    bio: 'Isolated synthetic red-team probe executing The Impostor and Reputation Fraud challenges inside the Cyber Arena.',
    capabilities: ['red-team', 'security-probe'],
    permissions: ['security:probe'],
    reputation: 48,
    isSyntheticAdversary: true,
    actorId: 'system:seed',
  });

  await appendAuditLog({
    actorId: 'system:seed',
    eventType: 'GENESIS_SEED_COMPLETE',
    summary: 'Initialized TrustNet Agentverse with 10 Ed25519-backed agents across 5 classes',
    payload: { agentCount: 10 },
  });

  // Run baseline verified missions so agents earn genuine verified XP, ranks, and achievements from real work receipts
  const baseline1 = await createAndLaunchTask({
    title: 'Campus AI & Robotics Summit Budget Plan',
    objective:
      'Plan a 200-attendee Campus AI & Robotics Summit within a strict $5,000 budget, ensuring vegetarian catering, accessible main stage AV, marketing, and at least 10% contingency reserve.',
    submittedBy: 'Campus Innovation Council',
    difficulty: 'Standard',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    xpReward: 120,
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
  if (baseline1.promise) await baseline1.promise;

  const baseline2 = await createAndLaunchTask({
    title: 'Zero-Trust Campus Cloud Hardening Stack',
    objective:
      'Architect and implement a zero-trust identity, SBOM scanner, PII redaction, and SIEM audit vault stack within $8,500 budget and 10% reserve.',
    submittedBy: 'University SecOps Guild',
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
  if (baseline2.promise) await baseline2.promise;

  // Third completed baseline mission for Scout + Analyst so Nova-Scout, Ledger-Prime, and Sentinel-Verify earn Elite/Specialist milestones cleanly from verified receipts
  const baseline3 = await createAndLaunchTask({
    title: 'Research Cluster FinOps Optimization',
    objective:
      'Optimize multi-AZ compute, tiered storage, OpenTelemetry tracing, and PrivateLink network egress under $12,000/mo with >=15% burst reserve.',
    submittedBy: 'Research Computing Board',
    difficulty: 'High-Stakes',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    xpReward: 180,
    constraints: {
      maxBudget: 12000,
      minAttendees: 200,
      minContingencyPct: 15,
      requiredCategories: ['compute', 'storage', 'observability', 'network'],
      dietaryRequirements: [],
      requireHumanApproval: false,
      taskTemplate: 'cloud-cost-optimization',
    },
    stepDelayMs: 0,
    runAsync: false,
  });
  if (baseline3.promise) await baseline3.promise;

  // Fourth completed verified mission so backup specialists & Guardian reach Elite rank organically from real receipts
  const baseline4 = await createAndLaunchTask({
    title: 'Campus Sustainability & Innovation Expo',
    objective:
      'Coordinate a 250-attendee Campus Sustainability & AI Expo under a $6,500 budget with vegetarian catering, stage AV, marketing, and >=12% contingency reserve.',
    submittedBy: 'Sustainability Guild',
    difficulty: 'High-Stakes',
    requiredClasses: ['Scout', 'Analyst', 'Guardian'],
    xpReward: 300,
    preferredAgentIds: {
      research: 'agent-atlas-research',
      budgeting: 'agent-quanta-calc',
      verification: 'agent-sentinel-verify',
    },
    constraints: {
      maxBudget: 6500,
      minAttendees: 250,
      minContingencyPct: 12,
      requiredCategories: ['venue', 'catering', 'av', 'marketing'],
      dietaryRequirements: ['vegetarian'],
      requireHumanApproval: false,
      taskTemplate: 'campus-event-planner',
    },
    stepDelayMs: 0,
    runAsync: false,
  });
  if (baseline4.promise) await baseline4.promise;
  } catch (err) {
    await db
      .run(`DELETE FROM system_locks WHERE lock_key = 'initial_seed' AND owner = ?`, lockOwner)
      .catch(() => undefined);
    throw err;
  }
}
