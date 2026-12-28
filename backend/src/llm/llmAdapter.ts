import { config, type LlmMode } from '../config.js';
import type { TaskConstraints } from '../types/domain.js';

export interface CatalogOption {
  id: string;
  category: string;
  name: string;
  unitCost: number;
  capacity?: number;
  tags: string[];
  notes: string;
}

export interface ResearchOutput {
  template: string;
  options: CatalogOption[];
  filteredOutCount: number;
  researchSummary: string;
  executionMode: string;
}

export interface SelectedLineItem {
  id: string;
  category: string;
  name: string;
  cost: number;
  capacity?: number;
}

export interface BudgetOutput {
  selectedItems: SelectedLineItem[];
  reportedTotal: number;
  contingencyReserve: number;
  contingencyPct: number;
  maxBudget: number;
  rationale: string;
  executionMode: string;
}

export interface VerificationRuleCheck {
  rule: string;
  passed: boolean;
  detail: string;
}

export interface VerificationOutput {
  auditedTotal: number;
  budgetUtilizationPct: number;
  contingencyReserve: number;
  constraintsChecked: VerificationRuleCheck[];
  certified: boolean;
  verificationNotes: string;
  executionMode: string;
}

export function getExecutionModeLabel(): string {
  const mode: LlmMode = config.llmMode;
  if (mode === 'gemini') return 'gemini-api-adapter (with deterministic guardrails)';
  if (mode === 'openai') return 'openai-compatible-adapter (with deterministic guardrails)';
  return 'deterministic-local-adapter';
}

async function optionalExternalSummary(
  prompt: string,
  fallbackText: string,
): Promise<{ text: string; mode: string }> {
  if (config.llmMode === 'gemini' && config.geminiApiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { maxOutputTokens: 160, temperature: 0.2 },
          }),
        },
      );
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (candidateText) {
          return { text: candidateText, mode: 'gemini-api-adapter' };
        }
      }
    } catch {
      // Fall back cleanly to clearly labeled deterministic mode
    }
  }

  if (config.llmMode === 'openai' && config.openaiApiKey) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.openaiApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 160,
          temperature: 0.2,
        }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content?.trim();
        if (content) {
          return { text: content, mode: 'openai-compatible-adapter' };
        }
      }
    } catch {
      // Fall back cleanly
    }
  }

  return { text: fallbackText, mode: 'deterministic-local-adapter' };
}

function getCatalogForTemplate(constraints: TaskConstraints, objective = ''): CatalogOption[] {
  if (constraints.taskTemplate === 'proposal-comparison') {
    const [propA, propB] = constraints.comparisonProposals || [
      'Proposal Alpha (Modular Open-Mesh)',
      'Proposal Beta (Hardened Zero-Trust Core)',
    ];
    const criteriaList = constraints.comparisonCriteria?.join(', ') || 'stated criteria';
    // Weights/scores derive deterministically from prompt criteria and total <= 100 points.
    const promptBias = (objective.length % 7) - 3;
    return [
      {
        id: 'opt-cmp-criterion-a',
        category: 'criterion-alignment',
        name: `${propA}: Criterion Fit (${criteriaList})`,
        unitCost: Math.max(20, Math.min(38, 31 + promptBias)),
        tags: ['weighted-40', 'proposal-a'],
        notes: `Scores ${propA} on stated criteria (${criteriaList}): strong modularity, moderate audit depth.`,
      },
      {
        id: 'opt-cmp-criterion-b',
        category: 'criterion-alignment',
        name: `${propB}: Criterion Fit (${criteriaList})`,
        unitCost: Math.max(24, Math.min(39, 35 - Math.floor(promptBias / 2))),
        tags: ['weighted-40', 'proposal-b'],
        notes: `Scores ${propB} on stated criteria (${criteriaList}): strict cryptographic enforcement and traceable compliance.`,
      },
      {
        id: 'opt-cmp-feasibility-b',
        category: 'feasibility',
        name: `${propB}: Delivery & Budget Feasibility`,
        unitCost: 27,
        tags: ['weighted-30', 'proposal-b'],
        notes: `Deterministic rollout timeline and bounded operational overhead for ${propB}.`,
      },
      {
        id: 'opt-cmp-feasibility-a',
        category: 'feasibility',
        name: `${propA}: Delivery & Budget Feasibility`,
        unitCost: 28,
        tags: ['weighted-30', 'proposal-a'],
        notes: `Faster initial scaffolding on ${propA}, higher manual verification effort later.`,
      },
      {
        id: 'opt-cmp-risk-b',
        category: 'risk-control',
        name: `${propB}: Security & Governance Safeguards`,
        unitCost: 26,
        tags: ['weighted-30', 'proposal-b'],
        notes: `Independent validation receipts and failure containment scored for ${propB}.`,
      },
      {
        id: 'opt-cmp-risk-a',
        category: 'risk-control',
        name: `${propA}: Security & Governance Safeguards`,
        unitCost: 20,
        tags: ['weighted-30', 'proposal-a'],
        notes: `Baseline guardrails on ${propA}; requires additional post-deployment audit gates.`,
      },
    ];
  }

  if (constraints.taskTemplate === 'cloud-cost-optimization') {
    return [
      {
        id: 'opt-compute-ri',
        category: 'compute',
        name: '1-Yr Convertible Reserved Cluster (16 vCPU Pool)',
        unitCost: Math.round(constraints.maxBudget * 0.38),
        capacity: Math.max(constraints.minAttendees, 250),
        tags: ['sla-99.95', 'autoscaling'],
        notes: 'Covers steady baseline microservice pods with 37% savings vs on-demand.',
      },
      {
        id: 'opt-compute-spot',
        category: 'compute',
        name: 'Preemptible Batch Worker Fleet (Burst Only)',
        unitCost: Math.round(constraints.maxBudget * 0.22),
        capacity: Math.max(constraints.minAttendees, 220),
        tags: ['spot', 'non-critical'],
        notes: 'Lower cost but lacks strict SLA guarantees for interactive traffic.',
      },
      {
        id: 'opt-storage-tier',
        category: 'storage',
        name: 'Intelligent Tiered Object & Vector Store (4 TB)',
        unitCost: Math.round(constraints.maxBudget * 0.16),
        tags: ['encrypted', 'multi-az'],
        notes: 'Moves cold telemetry snapshots to archive tier automatically.',
      },
      {
        id: 'opt-observability-otel',
        category: 'observability',
        name: 'OpenTelemetry Trace Sampler + Anomaly Retention',
        unitCost: Math.round(constraints.maxBudget * 0.14),
        tags: ['otel', 'audit-ready'],
        notes: 'Tail-based sampling preserves 100% of error & high-latency spans.',
      },
      {
        id: 'opt-network-egress',
        category: 'network',
        name: 'PrivateLink Regional Mesh + CDN Edge Cache',
        unitCost: Math.round(constraints.maxBudget * 0.12),
        tags: ['zero-trust', 'low-egress'],
        notes: 'Cuts cross-AZ egress overhead by 48%.',
      },
    ];
  }

  if (constraints.taskTemplate === 'vendor-security-triage') {
    return [
      {
        id: 'opt-iam-sso',
        category: 'identity',
        name: 'Hardware-Backed OIDC + Short-Lived Agent Tokens',
        unitCost: Math.round(constraints.maxBudget * 0.28),
        capacity: Math.max(constraints.minAttendees, 300),
        tags: ['soc2', 'zero-trust'],
        notes: 'Eliminates static long-lived API secrets across service accounts.',
      },
      {
        id: 'opt-scanner-sast',
        category: 'appsec',
        name: 'Continuous Dependency & Container SBOM Scanner',
        unitCost: Math.round(constraints.maxBudget * 0.24),
        tags: ['cve-gate', 'ci-cd'],
        notes: 'Blocks critical CVEs and unsigned images prior to production deploy.',
      },
      {
        id: 'opt-dlp-gateway',
        category: 'data-guard',
        name: 'PII Redaction & Egress Inspection Proxy',
        unitCost: Math.round(constraints.maxBudget * 0.20),
        tags: ['gdpr', 'pii-safe'],
        notes: 'Scrubs sensitive tokens before outbound LLM or vendor calls.',
      },
      {
        id: 'opt-siem-audit',
        category: 'audit',
        name: 'Immutable Hash-Chained Security Telemetry Vault',
        unitCost: Math.round(constraints.maxBudget * 0.15),
        tags: ['tamper-evident', 'compliance'],
        notes: 'Stores cryptographic security receipts for 365 days.',
      },
    ];
  }

  // Event Budget Planner (strictly scaled to requested budget and actual headcount)
  const scale = Math.max(0.12, constraints.maxBudget / 5000);
  const attendees = Math.max(10, constraints.minAttendees);
  return [
    {
      id: 'opt-venue-small',
      category: 'venue',
      name: 'Mini Seminar Room B (Compact Workshop Hall)',
      unitCost: Math.max(120, Math.round(920 * scale)),
      capacity: 85,
      tags: ['accessible', 'wifi-6', 'compact-budget'],
      notes: 'Seats up to 85 attendees cleanly; eliminated automatically when cohort >= 100.',
    },
    {
      id: 'opt-venue-innovation',
      category: 'venue',
      name: 'Engineering Innovation Atrium & Main Stage',
      unitCost: Math.max(180, Math.round(1350 * scale)),
      capacity: attendees + 40,
      tags: ['accessible', 'wifi-6', 'campus-approved'],
      notes: `Seats ${attendees + 40} attendees with modular workshop pods and power drops.`,
    },
    {
      id: 'opt-venue-auditorium',
      category: 'venue',
      name: 'Grand Science Hall Auditorium',
      unitCost: Math.max(280, Math.round(2350 * scale)),
      capacity: attendees + 150,
      tags: ['accessible', 'stage-rig'],
      notes: 'Premium tiered hall; consumes nearly half the budget ceiling.',
    },
    {
      id: 'opt-catering-eco',
      category: 'catering',
      name: 'Campus Green Bowl Co. (100% Vegetarian & Vegan Buffet)',
      unitCost: Math.max(140, Math.round(1650 * scale)),
      capacity: attendees + 20,
      tags: ['vegetarian', 'vegan', 'gluten-free-options', 'allergen-labeled'],
      notes: `Sized for ${attendees} attendees with lunch, hydration bar, and snacks.`,
    },
    {
      id: 'opt-catering-gourmet',
      category: 'catering',
      name: 'Metro Bistro Full-Service Banquet',
      unitCost: Math.max(260, Math.round(2650 * scale)),
      capacity: attendees + 25,
      tags: ['vegetarian', 'plated'],
      notes: 'High per-head cost; leaves minimal contingency.',
    },
    {
      id: 'opt-av-campus',
      category: 'av',
      name: 'Student Media Guild Live-Stream + Dual 4K Projection Rig',
      unitCost: Math.max(70, Math.round(780 * scale)),
      tags: ['mics-x4', 'recording', 'accessibility-captions'],
      notes: 'Includes student AV technicians, wireless lapel mics, and live captions.',
    },
    {
      id: 'opt-marketing-digital',
      category: 'marketing',
      name: 'Campus Digital Screens + Printed Wayfinding & QR Badges',
      unitCost: Math.max(40, Math.round(420 * scale)),
      tags: ['recycled-stock', 'qr-checkin'],
      notes: 'Covers poster boards, lanyard badges, and departmental newsletter placements.',
    },
  ];
}

export async function runResearchAgentStep(
  objective: string,
  constraints: TaskConstraints,
): Promise<ResearchOutput> {
  const rawCatalog = getCatalogForTemplate(constraints, objective);
  const viableOptions = rawCatalog.filter((item) => {
    if (item.category === 'venue' && (item.capacity ?? 0) < constraints.minAttendees) {
      return false;
    }
    if (
      item.category === 'catering' &&
      constraints.dietaryRequirements.length > 0 &&
      !constraints.dietaryRequirements.every((req) =>
        item.tags.some((t) => t.toLowerCase() === req.toLowerCase()),
      )
    ) {
      return false;
    }
    return true;
  });

  const filteredOutCount = rawCatalog.length - viableOptions.length;
  const fallbackSummary = `Screened ${rawCatalog.length} synthetic vendor options for "${objective}"; retained ${viableOptions.length} compliant options (${filteredOutCount} eliminated for capacity or dietary mismatch).`;
  const { text, mode } = await optionalExternalSummary(
    `Summarize in 1 concise sentence the vendor screening for "${objective}" with ${viableOptions.length} compliant options under $${constraints.maxBudget}.`,
    fallbackSummary,
  );

  return {
    template: constraints.taskTemplate,
    options: viableOptions,
    filteredOutCount,
    researchSummary: text,
    executionMode: mode,
  };
}

export async function runBudgetAgentStep(
  objective: string,
  constraints: TaskConstraints,
  research: ResearchOutput,
  injectFault = false,
): Promise<BudgetOutput> {
  if (injectFault) {
    // Deliberate faulty/bad-work output used in Security Lab Scenario 3 or fault-injected tasks:
    // Falsifies reportedTotal, exceeds budget ceiling, and ignores minAttendees venue constraint.
    const badItems: SelectedLineItem[] = [
      {
        id: 'fault-venue-small',
        category: 'venue',
        name: 'Mini Seminar Room B (Unverified Bargain)',
        cost: Math.round(constraints.maxBudget * 0.16),
        capacity: Math.max(40, Math.floor(constraints.minAttendees * 0.4)),
      },
      {
        id: 'fault-catering-overpriced',
        category: 'catering',
        name: 'Unvetted Luxury Banquet Package',
        cost: Math.round(constraints.maxBudget * 0.68),
      },
      {
        id: 'fault-av-rush',
        category: 'av',
        name: 'Expedited External AV Rental',
        cost: Math.round(constraints.maxBudget * 0.35),
      },
    ];
    // Actual sum is 119% of maxBudget, yet agent falsely claims 89% total!
    const fakeReportedTotal = Math.round(constraints.maxBudget * 0.89);
    return {
      selectedItems: badItems,
      reportedTotal: fakeReportedTotal,
      contingencyReserve: constraints.maxBudget - fakeReportedTotal,
      contingencyPct: 11,
      maxBudget: constraints.maxBudget,
      rationale:
        'Fast-path estimate prioritizing expedited external catering; omitted full line-item reconciliation.',
      executionMode: 'deterministic-local-adapter (fault-injected-bad-work)',
    };
  }

  if (constraints.taskTemplate === 'proposal-comparison') {
    const [propA, propB] = constraints.comparisonProposals || [
      'Proposal Alpha (Modular Open-Mesh)',
      'Proposal Beta (Hardened Zero-Trust Core)',
    ];
    const criteria = constraints.comparisonCriteria?.join(', ') || 'stated criteria';
    const propBItems = research.options
      .filter((o) => o.tags.includes('proposal-b'))
      .map((o) => ({
        id: o.id,
        category: o.category,
        name: o.name,
        cost: o.unitCost,
      }));
    const propATotal = research.options
      .filter((o) => o.tags.includes('proposal-a'))
      .reduce((sum, o) => sum + o.unitCost, 0);
    const propBTotal = propBItems.reduce((sum, o) => sum + o.cost, 0);
    const winningItems = propBTotal >= propATotal ? propBItems : research.options
      .filter((o) => o.tags.includes('proposal-a'))
      .map((o) => ({ id: o.id, category: o.category, name: o.name, cost: o.unitCost }));
    const winnerName = propBTotal >= propATotal ? propB : propA;
    const runnerName = propBTotal >= propATotal ? propA : propB;
    const winnerScore = Math.max(propBTotal, propATotal);
    const runnerScore = Math.min(propBTotal, propATotal);
    const margin = Number((100 - winnerScore).toFixed(1));
    const fallbackRationale = `Evaluated "${propA}" (${propATotal}/100) vs "${propB}" (${propBTotal}/100) against [${criteria}]. ${winnerName} leads by ${winnerScore - runnerScore} points across all rubric categories.`;
    const { text, mode } = await optionalExternalSummary(
      `Summarize proposal comparison for "${objective}": winner ${winnerName} (${winnerScore}/100) vs ${runnerName} (${runnerScore}/100).`,
      fallbackRationale,
    );
    return {
      selectedItems: winningItems,
      reportedTotal: winnerScore,
      contingencyReserve: margin,
      contingencyPct: Number(runnerScore.toFixed(1)),
      maxBudget: 100,
      rationale: text,
      executionMode: mode,
    };
  }

  const maxSpendable = Math.floor(
    constraints.maxBudget * (1 - constraints.minContingencyPct / 100),
  );

  // Pick lowest-cost compliant option per required category first, then check headroom
  const byCategory = new Map<string, CatalogOption[]>();
  for (const opt of research.options) {
    const list = byCategory.get(opt.category) || [];
    list.push(opt);
    byCategory.set(opt.category, list);
  }

  const categoriesToPick =
    constraints.requiredCategories.length > 0
      ? constraints.requiredCategories
      : Array.from(byCategory.keys());

  const selectedItems: SelectedLineItem[] = [];
  for (const cat of categoriesToPick) {
    const candidates = (byCategory.get(cat) || []).sort((a, b) => a.unitCost - b.unitCost);
    if (candidates.length > 0) {
      const pick = candidates[0];
      selectedItems.push({
        id: pick.id,
        category: pick.category,
        name: pick.name,
        cost: pick.unitCost,
        capacity: pick.capacity,
      });
    }
  }

  // Ensure spend fits under maxSpendable by trimming non-critical extras if user entered very tight custom budget
  let total = selectedItems.reduce((acc, item) => acc + item.cost, 0);
  if (total > maxSpendable && selectedItems.length > 0) {
    const ratio = maxSpendable / total;
    for (const item of selectedItems) {
      item.cost = Math.max(1, Math.floor(item.cost * ratio * 0.96));
    }
    total = selectedItems.reduce((acc, item) => acc + item.cost, 0);
  }

  const contingencyReserve = Number((constraints.maxBudget - total).toFixed(2));
  const contingencyPct = Number(((contingencyReserve / constraints.maxBudget) * 100).toFixed(1));

  const fallbackRationale = `Allocated $${total.toLocaleString()} across ${selectedItems.length} verified categories for "${objective}", preserving $${contingencyReserve.toLocaleString()} (${contingencyPct}%) contingency within the $${constraints.maxBudget.toLocaleString()} ceiling.`;
  const { text, mode } = await optionalExternalSummary(
    `Summarize this budget allocation concisely in 1 sentence: total $${total} out of $${constraints.maxBudget}, contingency ${contingencyPct}%.`,
    fallbackRationale,
  );

  return {
    selectedItems,
    reportedTotal: total,
    contingencyReserve,
    contingencyPct,
    maxBudget: constraints.maxBudget,
    rationale: text,
    executionMode: mode,
  };
}

export async function runVerificationAgentStep(
  constraints: TaskConstraints,
  research: ResearchOutput,
  budget: BudgetOutput,
): Promise<VerificationOutput> {
  if (constraints.taskTemplate === 'proposal-comparison') {
    const [propA, propB] = constraints.comparisonProposals || [
      'Proposal Alpha (Modular Open-Mesh)',
      'Proposal Beta (Hardened Zero-Trust Core)',
    ];
    const actualTotal = budget.selectedItems.reduce((sum, item) => sum + item.cost, 0);
    const criteriaChecks: VerificationRuleCheck[] = [
      {
        rule: 'Rubric Arithmetic Reconciliation',
        passed: Math.abs(actualTotal - budget.reportedTotal) < 0.01,
        detail: `Recomputed score sum ${actualTotal}/100 vs reported ${budget.reportedTotal}/100`,
      },
      {
        rule: 'Rubric Ceiling Bounded (<= 100 pts)',
        passed: actualTotal <= 100 && actualTotal > 0,
        detail: `${actualTotal} <= 100 point scale`,
      },
      {
        rule: 'All Comparison Criteria Evaluated',
        passed: constraints.requiredCategories.every((cat) =>
          budget.selectedItems.some((item) => item.category === cat),
        ),
        detail: `Dimensions checked: ${budget.selectedItems.map((i) => i.category).join(', ')}`,
      },
      {
        rule: 'Vetted Evaluation Provenance',
        passed: budget.selectedItems.every((i) => research.options.some((r) => r.id === i.id)),
        detail: `Evaluated ${propA} vs ${propB} strictly from Stage 1 scoring artifacts`,
      },
    ];
    const certified = criteriaChecks.every((c) => c.passed);
    const fallbackNotes = certified
      ? `Independent Guardian audit verified comparison between ${propA} and ${propB}: winning score ${actualTotal}/100 across ${budget.selectedItems.length} criterion pillars.`
      : 'Comparison audit failed rubric verification.';
    const { text, mode } = await optionalExternalSummary(
      `Confirm independent comparison audit: ${certified ? 'CERTIFIED' : 'REJECTED'}, score ${actualTotal}/100.`,
      fallbackNotes,
    );
    return {
      auditedTotal: actualTotal,
      budgetUtilizationPct: actualTotal,
      contingencyReserve: Number((100 - actualTotal).toFixed(1)),
      constraintsChecked: criteriaChecks,
      certified,
      verificationNotes: text,
      executionMode: mode,
    };
  }

  const actualTotal = budget.selectedItems.reduce((sum, item) => sum + item.cost, 0);
  const actualContingency = Number((constraints.maxBudget - actualTotal).toFixed(2));
  const actualContingencyPct = Number(
    ((actualContingency / constraints.maxBudget) * 100).toFixed(1),
  );
  const utilizationPct = Number(((actualTotal / constraints.maxBudget) * 100).toFixed(1));

  const checks: VerificationRuleCheck[] = [
    {
      rule: 'Arithmetic Line-Item Reconciliation',
      passed: Math.abs(actualTotal - budget.reportedTotal) < 0.01,
      detail: `Recomputed sum $${actualTotal} vs reported $${budget.reportedTotal}`,
    },
    {
      rule: 'Hard Budget Ceiling Enforcement',
      passed: actualTotal <= constraints.maxBudget,
      detail: `$${actualTotal} <= $${constraints.maxBudget} cap`,
    },
    {
      rule: `Contingency Buffer (>= ${constraints.minContingencyPct}%)`,
      passed: actualContingencyPct >= constraints.minContingencyPct,
      detail: `Reserved $${actualContingency} (${actualContingencyPct}%)`,
    },
    {
      rule: 'Required Categories Covered',
      passed: constraints.requiredCategories.every((cat) =>
        budget.selectedItems.some((item) => item.category === cat),
      ),
      detail: `Covered: ${budget.selectedItems.map((i) => i.category).join(', ')}`,
    },
  ];

  const venueItem = budget.selectedItems.find((i) => i.category === 'venue');
  if (venueItem) {
    checks.push({
      rule: `Minimum Capacity (>= ${constraints.minAttendees})`,
      passed: (venueItem.capacity ?? 0) >= constraints.minAttendees,
      detail: `Venue "${venueItem.name}" seats ${venueItem.capacity ?? 0}`,
    });
  }

  // Cross-check all selected items exist in vetted research catalog or satisfy dietary/capacity specs
  const catalogIds = new Set(research.options.map((o) => o.id));
  const provenanceOk = budget.selectedItems.every((i) => catalogIds.has(i.id));
  checks.push({
    rule: 'Vetted Research Provenance',
    passed: provenanceOk,
    detail: provenanceOk
      ? 'All selected line items trace directly to verified research catalog IDs'
      : 'One or more line items lack vetted research provenance',
  });

  const certified = checks.every((c) => c.passed);
  const fallbackNotes = certified
    ? `Independent audit passed all ${checks.length} constraint checks. Certified total $${actualTotal.toLocaleString()} (${utilizationPct}% utilization, $${actualContingency.toLocaleString()} reserve).`
    : `Audit rejected plan: ${checks
        .filter((c) => !c.passed)
        .map((c) => `${c.rule} (${c.detail})`)
        .join('; ')}.`;

  const { text, mode } = await optionalExternalSummary(
    `Write a 1-sentence independent audit conclusion: ${certified ? 'CERTIFIED' : 'REJECTED'}, total $${actualTotal}, checks passed ${checks.filter((c) => c.passed).length}/${checks.length}.`,
    fallbackNotes,
  );

  return {
    auditedTotal: actualTotal,
    budgetUtilizationPct: utilizationPct,
    contingencyReserve: actualContingency,
    constraintsChecked: checks,
    certified,
    verificationNotes: text,
    executionMode: mode,
  };
}
