import type { QuestDifficulty, TaskConstraints } from '../types/domain.js';

export interface ParsedParadoxMission {
  title: string;
  objective: string;
  difficulty: QuestDifficulty;
  xpReward: number;
  constraints: TaskConstraints;
  analysisSummary: string;
}

export type ParadoxAskResolution =
  | { kind: 'invalid'; error: string }
  | {
      kind: 'response';
      intent: 'greeting' | 'unsupported';
      prompt: string;
      title: string;
      reply: string;
      supportedExamples: string[];
    }
  | { kind: 'mission'; plan: ParsedParadoxMission };

const SUPPORTED_EXAMPLES = [
  'Plan a campus event for 200 attendees within $5,000.',
  'Plan a campus event for 50 attendees within $1,200.',
  'Optimize cloud FinOps infrastructure within $12,000 with 15% reserve.',
  'Compare two fictional project proposals against reliability and cost criteria.',
];

const GREETING_RE =
  /^(?:hello|hi|hey|greetings|howdy|yo|sup|good\s+(?:morning|afternoon|evening)|thanks|thank\s+you|who\s+are\s+you|what\s+can\s+you\s+do|help)(?:[\s,!?.]|paradox|agentverse|trustnet|there)*$/i;

function extractProposalsAndCriteria(prompt: string): {
  proposals: [string, string];
  criteria: string[];
} {
  const vsMatch = prompt.match(/compare\s+(.{2,45}?)\s+(?:vs\.?|versus|and)\s+(.{2,45}?)(?:\s+(?:against|on|by|for|with|using)\b|$|[.?])/i);
  const proposals: [string, string] =
    vsMatch && !/\btwo\b|\bfictional\b|\bproposals\b/i.test(vsMatch[1])
      ? [vsMatch[1].trim(), vsMatch[2].trim()]
      : ['Proposal Alpha (Modular Open-Mesh)', 'Proposal Beta (Hardened Zero-Trust Core)'];

  const critMatch = prompt.match(/(?:against|based\s+on|by|using|criteria?:?)\s+([^.?!]+)$/i);
  const rawCriteria = critMatch?.[1]?.trim();
  if (rawCriteria && rawCriteria.length > 2) {
    const cleaned = rawCriteria.replace(/^(?:a|the)\s+/i, '').trim();
    const parts = cleaned
      .split(/\s*(?:,|and|&)\s*/i)
      .map((s) => s.replace(/\bcriterion\b|\bcriteria\b/gi, '').trim())
      .filter((s) => s.length >= 2);
    return {
      proposals,
      criteria: parts.length > 0 ? parts : [cleaned],
    };
  }
  return {
    proposals,
    criteria: ['criterion alignment', 'implementation feasibility', 'governance & risk control'],
  };
}

/**
 * Classifies and validates Ask Paradox prompts so greetings or unsupported requests
 * never silently fall back into the Campus Event Budget Planner.
 */
export function classifyAndParseParadoxPrompt(
  rawPrompt: string,
  overrides?: {
    injectFaultScenario?: boolean;
    requireHumanApproval?: boolean;
  },
): ParadoxAskResolution {
  if (typeof rawPrompt !== 'string') {
    return { kind: 'invalid', error: 'Prompt must be text.' };
  }

  const prompt = rawPrompt.trim();
  if (!prompt || !/[a-zA-Z0-9]{2,}/.test(prompt)) {
    return {
      kind: 'invalid',
      error: 'Please enter a clear prompt or mission for Paradox (blank or punctuation-only input cannot be executed).',
    };
  }

  if (prompt.length > 500) {
    return {
      kind: 'invalid',
      error: 'Prompt is too long (maximum 500 characters).',
    };
  }

  if (/\$\s*-\d|(?:budget|under|max|cap|within)\s*(?:of\s*)?-\d/i.test(prompt)) {
    return {
      kind: 'invalid',
      error: 'Budget ceiling must be a positive dollar amount (>= $100).',
    };
  }

  if (/-\d+\s*(?:attendees|guests|people|students|users|seats)/i.test(prompt)) {
    return {
      kind: 'invalid',
      error: 'Attendee count must be a positive integer.',
    };
  }

  const lower = prompt.toLowerCase();

  if (GREETING_RE.test(prompt)) {
    return {
      kind: 'response',
      intent: 'greeting',
      prompt,
      title: 'Paradox Greeting',
      reply:
        'Hello! I am Paradox, your coordinator in TrustNet (running in honest deterministic local mode with no paid external LLM APIs). Tell me which verifiable multi-agent workflow to run — for example an event budget with a dollar cap and attendee count, a cloud FinOps audit, security hardening, or comparing two proposals against stated criteria.',
      supportedExamples: SUPPORTED_EXAMPLES,
    };
  }

  // Extract explicit dollar budgets like "$5,000", "$1,200", "budget 1200", "within 5000"
  const budgetMatch =
    prompt.match(/\$\s*([\d,]+)/) ||
    prompt.match(/(?:budget|under|max|cap|within)\s*(?:of\s*)?\$?\s*([\d,]{1,7})/i);
  const hasExplicitBudget = Boolean(budgetMatch);
  const parsedBudget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : NaN;

  if (hasExplicitBudget && (!Number.isFinite(parsedBudget) || parsedBudget < 100)) {
    return {
      kind: 'invalid',
      error: `Explicit budget ($${Number.isFinite(parsedBudget) ? parsedBudget : 0}) is too low or invalid; please provide a budget of at least $100.`,
    };
  }

  // Extract attendee/capacity numbers like "50 attendees", "200 guests"
  const capacityMatch = prompt.match(/(\d{1,5})\s*(?:attendees|guests|people|students|users|seats)/i);
  const parsedCapacity = capacityMatch ? Number(capacityMatch[1]) : 200;
  if (capacityMatch && (!Number.isFinite(parsedCapacity) || parsedCapacity < 1)) {
    return {
      kind: 'invalid',
      error: 'Attendee count must be at least 1.',
    };
  }

  const reserveMatch = prompt.match(/(\d{1,2})\s*%\s*(?:contingency|reserve|buffer)/i);
  const minContingencyPct = reserveMatch ? Math.min(40, Math.max(5, Number(reserveMatch[1]))) : 10;

  const injectFault =
    overrides?.injectFaultScenario ??
    (lower.includes('fault') || lower.includes('bad work') || lower.includes('corrupt'));
  const requireHumanApproval =
    overrides?.requireHumanApproval ?? (lower.includes('approval') || lower.includes('sign-off'));

  const isComparison =
    /\b(compare|comparison|versus|vs|proposals?|evaluate\b.*\b(?:against|criteria|criterion)|trade[-\s]?off)\b/i.test(
      prompt,
    );
  if (isComparison) {
    const { proposals, criteria } = extractProposalsAndCriteria(prompt);
    return {
      kind: 'mission',
      plan: {
        title: prompt.length <= 68 ? prompt : `Proposal Comparison (${proposals[0]} vs ${proposals[1]})`,
        objective: prompt,
        difficulty: 'High-Stakes',
        xpReward: 105,
        constraints: {
          maxBudget: 100,
          minAttendees: 1,
          minContingencyPct: 0,
          requiredCategories: ['criterion-alignment', 'feasibility', 'risk-control'],
          dietaryRequirements: [],
          requireHumanApproval,
          injectFaultScenario: injectFault,
          comparisonProposals: proposals,
          comparisonCriteria: criteria,
          taskTemplate: 'proposal-comparison',
        },
        analysisSummary: `Parsed structured comparison for "${proposals[0]}" vs "${proposals[1]}" against [${criteria.join(', ')}]. Dispatching Scout, Analyst, and Guardian.`,
      },
    };
  }

  const isCloud =
    /\b(cloud|finops|server|kubernetes|k8s|cluster|aws|gcp|azure|infrastructure|compute|hosting)\b/i.test(
      prompt,
    );
  if (isCloud) {
    const maxBudget = Number.isFinite(parsedBudget) ? parsedBudget : 12000;
    return {
      kind: 'mission',
      plan: {
        title: prompt.length <= 68 ? prompt : `Cloud FinOps Audit ($${maxBudget.toLocaleString()})`,
        objective: prompt,
        difficulty: 'High-Stakes',
        xpReward: 120,
        constraints: {
          maxBudget,
          minAttendees: parsedCapacity,
          minContingencyPct: Math.max(minContingencyPct, 12),
          requiredCategories: ['compute', 'storage', 'observability', 'network'],
          dietaryRequirements: [],
          requireHumanApproval,
          injectFaultScenario: injectFault,
          taskTemplate: 'cloud-cost-optimization',
        },
        analysisSummary: `Parsed Cloud FinOps objective: cap $${maxBudget.toLocaleString()}/mo, >=${Math.max(minContingencyPct, 12)}% burst reserve. Dispatching Research, Analytics, and Security specialists.`,
      },
    };
  }

  const isSecurity =
    /\b(security|zero-trust|hardening|compliance|soc2|vulnerability|firewall|audit\s+stack|threat)\b/i.test(
      prompt,
    );
  if (isSecurity) {
    const maxBudget = Number.isFinite(parsedBudget) ? parsedBudget : 8500;
    return {
      kind: 'mission',
      plan: {
        title: prompt.length <= 68 ? prompt : `Zero-Trust Security Plan ($${maxBudget.toLocaleString()})`,
        objective: prompt,
        difficulty: 'Critical',
        xpReward: 150,
        constraints: {
          maxBudget,
          minAttendees: parsedCapacity,
          minContingencyPct,
          requiredCategories: ['identity', 'appsec', 'data-guard', 'audit'],
          dietaryRequirements: [],
          requireHumanApproval,
          injectFaultScenario: injectFault,
          taskTemplate: 'vendor-security-triage',
        },
        analysisSummary: `Parsed Security Architecture objective: cap $${maxBudget.toLocaleString()}, >=${minContingencyPct}% reserve. Summoning Research, Analytics, and Security Guardians.`,
      },
    };
  }

  const isEventBudget =
    /\b(event|campus|hackathon|summit|conference|workshop|expo|fair|festival|meetup|gala|party|budget|venue|catering|attendees|guests|students)\b/i.test(
      prompt,
    ) || hasExplicitBudget;

  if (isEventBudget) {
    const maxBudget = Number.isFinite(parsedBudget) ? parsedBudget : 5000;
    const dietaryRequirements: string[] = [];
    if (lower.includes('vegan')) dietaryRequirements.push('vegan');
    else if (lower.includes('vegetarian') || lower.includes('campus') || lower.includes('event')) {
      dietaryRequirements.push('vegetarian');
    }

    return {
      kind: 'mission',
      plan: {
        title:
          prompt.length <= 68
            ? prompt
            : `Event Budget ($${maxBudget.toLocaleString()} / ${parsedCapacity} attendees)`,
        objective: prompt,
        difficulty: 'Standard',
        xpReward: 90,
        constraints: {
          maxBudget,
          minAttendees: parsedCapacity,
          minContingencyPct,
          requiredCategories: ['venue', 'catering', 'av', 'marketing'],
          dietaryRequirements,
          requireHumanApproval,
          injectFaultScenario: injectFault,
          taskTemplate: 'campus-event-planner',
        },
        analysisSummary: `Parsed Event Budget objective: $${maxBudget.toLocaleString()} ceiling, >=${parsedCapacity} attendees, ${minContingencyPct}% contingency reserve. Discovering qualified Research, Analytics & Security agents.`,
      },
    };
  }

  return {
    kind: 'response',
    intent: 'unsupported',
    prompt,
    title: 'Unsupported Request (Deterministic Demo Scope)',
    reply: `Paradox cannot complete "${prompt}" because this local deterministic adapter does not run general-purpose LLM tasks or external actions. Supported verifiable multi-agent workflows are: Event Budget Planning, Cloud FinOps Optimization, Zero-Trust Security Architecture, and Proposal Comparison against stated criteria.`,
    supportedExamples: SUPPORTED_EXAMPLES,
  };
}

export function parseNaturalLanguageMission(
  rawPrompt: string,
  overrides?: {
    injectFaultScenario?: boolean;
    requireHumanApproval?: boolean;
  },
): ParsedParadoxMission {
  const resolution = classifyAndParseParadoxPrompt(rawPrompt, overrides);
  if (resolution.kind === 'mission') {
    return resolution.plan;
  }
  throw new Error(resolution.kind === 'invalid' ? resolution.error : resolution.reply);
}
