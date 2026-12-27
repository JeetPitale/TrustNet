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

function getCatalogForTemplate(constraints: TaskConstraints): CatalogOption[] {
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

  // Default: Campus Event Budget Planner (and custom tasks scaled dynamically to budget)
  const scale = Math.max(0.4, constraints.maxBudget / 5000);
  const attendees = Math.max(constraints.minAttendees, 200);
  return [
    {
      id: 'opt-venue-innovation',
      category: 'venue',
      name: 'Engineering Innovation Atrium & Main Stage',
      unitCost: Math.round(1350 * scale),
      capacity: attendees + 40,
      tags: ['accessible', 'wifi-6', 'campus-approved'],
      notes: `Seats ${attendees + 40} attendees with modular workshop pods and power drops.`,
    },
    {
      id: 'opt-venue-auditorium',
      category: 'venue',
      name: 'Grand Science Hall Auditorium',
      unitCost: Math.round(2350 * scale),
      capacity: attendees + 150,
      tags: ['accessible', 'stage-rig'],
      notes: 'Premium tiered hall; consumes nearly half the budget ceiling.',
    },
    {
      id: 'opt-venue-small',
      category: 'venue',
      name: 'Mini Seminar Room B (Undersized)',
      unitCost: Math.round(650 * scale),
      capacity: Math.max(40, Math.floor(attendees * 0.4)),
      tags: ['budget'],
      notes: 'Low cost but fails capacity requirement for large cohorts.',
    },
    {
      id: 'opt-catering-eco',
      category: 'catering',
      name: 'Campus Green Bowl Co. (100% Vegetarian & Vegan Buffet)',
      unitCost: Math.round(1650 * scale),
      capacity: attendees + 20,
      tags: ['vegetarian', 'vegan', 'gluten-free-options', 'allergen-labeled'],
      notes: 'Provides full lunch, hydration bar, and afternoon energy snacks.',
    },
    {
      id: 'opt-catering-gourmet',
      category: 'catering',
      name: 'Metro Bistro Full-Service Banquet',
      unitCost: Math.round(2650 * scale),
      capacity: attendees + 25,
      tags: ['vegetarian', 'plated'],
      notes: 'High per-head cost; leaves minimal contingency.',
    },
    {
      id: 'opt-av-campus',
      category: 'av',
      name: 'Student Media Guild Live-Stream + Dual 4K Projection Rig',
      unitCost: Math.round(780 * scale),
      tags: ['mics-x4', 'recording', 'accessibility-captions'],
      notes: 'Includes 2 student AV technicians, wireless lapel mics, and live captions.',
    },
    {
      id: 'opt-marketing-digital',
      category: 'marketing',
      name: 'Campus Digital Screens + Printed Wayfinding & QR Badges',
      unitCost: Math.round(420 * scale),
      tags: ['recycled-stock', 'qr-checkin'],
      notes: 'Covers poster boards, lanyard badges, and departmental newsletter placements.',
    },
  ];
}

export async function runResearchAgentStep(
  objective: string,
  constraints: TaskConstraints,
): Promise<ResearchOutput> {
  const rawCatalog = getCatalogForTemplate(constraints);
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
