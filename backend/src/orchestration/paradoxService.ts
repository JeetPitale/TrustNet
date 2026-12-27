import type { QuestDifficulty, TaskConstraints } from '../types/domain.js';

export interface ParsedParadoxMission {
  title: string;
  objective: string;
  difficulty: QuestDifficulty;
  xpReward: number;
  constraints: TaskConstraints;
  analysisSummary: string;
}

/**
 * Deterministic natural-language parser for the "Ask Paradox" interface.
 * Extracts budget caps, capacity targets, dietary preferences, and domain template.
 */
export function parseNaturalLanguageMission(
  rawPrompt: string,
  overrides?: {
    injectFaultScenario?: boolean;
    requireHumanApproval?: boolean;
  },
): ParsedParadoxMission {
  const prompt = rawPrompt.trim();
  const lower = prompt.toLowerCase();

  // Extract dollar amounts like "$5,000", "$4500", "budget 6000", "under 3500"
  const budgetMatch =
    prompt.match(/\$\s*([\d,]+)/) ||
    prompt.match(/(?:budget|under|max|cap|within)\s*(?:of\s*)?\$?\s*([\d,]{3,})/i);
  const parsedBudget = budgetMatch ? Number(budgetMatch[1].replace(/,/g, '')) : NaN;

  // Extract attendee/capacity numbers like "200 attendees", "150 guests", "300 people"
  const capacityMatch = prompt.match(/(\d{2,5})\s*(?:attendees|guests|people|students|users|seats)/i);
  const parsedCapacity = capacityMatch ? Number(capacityMatch[1]) : 200;

  // Extract contingency percentage if stated
  const reserveMatch = prompt.match(/(\d{1,2})\s*%\s*(?:contingency|reserve|buffer)/i);
  const minContingencyPct = reserveMatch ? Math.min(40, Math.max(5, Number(reserveMatch[1]))) : 10;

  const isCloud =
    lower.includes('cloud') ||
    lower.includes('finops') ||
    lower.includes('server') ||
    lower.includes('kubernetes') ||
    lower.includes('aws');

  const isSecurity =
    lower.includes('security') ||
    lower.includes('zero-trust') ||
    lower.includes('audit') ||
    lower.includes('compliance') ||
    lower.includes('hardening');

  const dietaryRequirements: string[] = [];
  if (lower.includes('vegan')) dietaryRequirements.push('vegan');
  else if (lower.includes('vegetarian') || lower.includes('campus') || lower.includes('event')) {
    dietaryRequirements.push('vegetarian');
  }

  const injectFault =
    overrides?.injectFaultScenario ??
    (lower.includes('fault') || lower.includes('bad work') || lower.includes('corrupt'));
  const requireHumanApproval =
    overrides?.requireHumanApproval ?? (lower.includes('approval') || lower.includes('sign-off'));

  if (isCloud) {
    const maxBudget = Number.isFinite(parsedBudget) && parsedBudget >= 1000 ? parsedBudget : 12000;
    return {
      title: prompt.length <= 58 ? prompt : 'Cloud Infrastructure Cost Audit',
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
    };
  }

  if (isSecurity) {
    const maxBudget = Number.isFinite(parsedBudget) && parsedBudget >= 1000 ? parsedBudget : 8500;
    return {
      title: prompt.length <= 58 ? prompt : 'Zero-Trust Security Stack Plan',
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
    };
  }

  const maxBudget = Number.isFinite(parsedBudget) && parsedBudget >= 500 ? parsedBudget : 5000;
  return {
    title: prompt.length <= 58 ? prompt : 'Campus Event Budget Planner',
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
  };
}
