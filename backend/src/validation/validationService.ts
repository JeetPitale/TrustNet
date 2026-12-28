import type { TaskConstraints } from '../types/domain.js';
import type {
  BudgetOutput,
  ResearchOutput,
  VerificationOutput,
} from '../llm/llmAdapter.js';

export interface ValidationOutcome {
  passed: boolean;
  violations: string[];
  summary: string;
  metrics: Record<string, unknown>;
}

/**
 * Independent deterministic validation engine.
 * Never trusts self-reported agent status or claimed totals; recomputes everything from raw artifacts.
 */
export function validateResearchOutput(
  output: ResearchOutput | null | undefined,
  constraints: TaskConstraints,
): ValidationOutcome {
  const violations: string[] = [];
  if (!output || !Array.isArray(output.options)) {
    return {
      passed: false,
      violations: ['Missing or malformed research options array.'],
      summary: 'Research validation failed: missing structured vendor catalog.',
      metrics: {},
    };
  }

  if (output.options.length < 3) {
    violations.push(`Expected at least 3 vetted options, received ${output.options.length}.`);
  }

  for (const opt of output.options) {
    if (typeof opt.unitCost !== 'number' || !Number.isFinite(opt.unitCost) || opt.unitCost <= 0) {
      violations.push(`Invalid unitCost on option "${opt.name}".`);
    }
    if (opt.category === 'venue' && (opt.capacity ?? 0) < constraints.minAttendees) {
      violations.push(
        `Venue "${opt.name}" capacity (${opt.capacity ?? 0}) is below required ${constraints.minAttendees}.`,
      );
    }
  }

  for (const reqCat of constraints.requiredCategories) {
    if (!output.options.some((o) => o.category === reqCat)) {
      violations.push(`No viable option returned for required category "${reqCat}".`);
    }
  }

  const passed = violations.length === 0;
  return {
    passed,
    violations,
    summary: passed
      ? `Validated ${output.options.length} compliant options covering all ${constraints.requiredCategories.length} required categories.`
      : `Research rejected (${violations.length} violations): ${violations.join(' ')}`,
    metrics: {
      optionCount: output.options.length,
      filteredOutCount: output.filteredOutCount,
    },
  };
}

export function validateBudgetOutput(
  output: BudgetOutput | null | undefined,
  constraints: TaskConstraints,
  research: ResearchOutput,
): ValidationOutcome {
  const violations: string[] = [];
  if (!output || !Array.isArray(output.selectedItems) || output.selectedItems.length === 0) {
    return {
      passed: false,
      violations: ['Missing or empty selectedItems allocation list.'],
      summary: 'Budget validation failed: no line items submitted.',
      metrics: {},
    };
  }

  for (const item of output.selectedItems) {
    if (typeof item.cost !== 'number' || !Number.isFinite(item.cost) || item.cost <= 0) {
      violations.push(`Line item "${item.name}" has invalid cost (${item.cost}).`);
    }
  }

  const recomputedTotal = Number(
    output.selectedItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2),
  );
  if (Math.abs(recomputedTotal - Number(output.reportedTotal)) > 0.01) {
    violations.push(
      `Arithmetic discrepancy: reported total $${output.reportedTotal} disagrees with actual line-item sum $${recomputedTotal}.`,
    );
  }

  if (recomputedTotal > constraints.maxBudget) {
    violations.push(
      `Budget ceiling breach: actual total $${recomputedTotal} exceeds max budget $${constraints.maxBudget}.`,
    );
  }

  const actualContingency = Number((constraints.maxBudget - recomputedTotal).toFixed(2));
  const actualContingencyPct = Number(
    ((actualContingency / constraints.maxBudget) * 100).toFixed(1),
  );
  if (actualContingencyPct < constraints.minContingencyPct) {
    violations.push(
      `Contingency reserve ${actualContingencyPct}% is below minimum required ${constraints.minContingencyPct}%.`,
    );
  }

  for (const reqCat of constraints.requiredCategories) {
    if (!output.selectedItems.some((item) => item.category === reqCat)) {
      violations.push(`Required category "${reqCat}" missing from budget allocation.`);
    }
  }

  const venue = output.selectedItems.find((i) => i.category === 'venue');
  if (venue && (venue.capacity ?? 0) < constraints.minAttendees) {
    violations.push(
      `Selected venue "${venue.name}" capacity (${venue.capacity ?? 0}) is below minimum ${constraints.minAttendees} attendees.`,
    );
  }

  const researchedIds = new Set(research.options.map((o) => o.id));
  for (const item of output.selectedItems) {
    if (!researchedIds.has(item.id)) {
      violations.push(
        `Unvetted item "${item.name}" (${item.id}) was not sourced from validated research catalog.`,
      );
    }
  }

  const passed = violations.length === 0;
  return {
    passed,
    violations,
    summary: passed
      ? `Independently verified $${recomputedTotal.toLocaleString()} total across ${output.selectedItems.length} line items (${actualContingencyPct}% contingency reserve).`
      : `Independent budget validation failed (${violations.length} violations): ${violations.join(' ')}`,
    metrics: {
      recomputedTotal,
      reportedTotal: output.reportedTotal,
      actualContingency,
      actualContingencyPct,
    },
  };
}

export function validateVerificationOutput(
  output: VerificationOutput | null | undefined,
  budget: BudgetOutput,
  constraints: TaskConstraints,
): ValidationOutcome {
  const violations: string[] = [];
  if (!output) {
    return {
      passed: false,
      violations: ['Missing verification report.'],
      summary: 'Verification output missing.',
      metrics: {},
    };
  }

  const actualTotal = Number(
    budget.selectedItems.reduce((sum, item) => sum + item.cost, 0).toFixed(2),
  );
  if (Math.abs(output.auditedTotal - actualTotal) > 0.01) {
    violations.push(
      constraints.taskTemplate === 'proposal-comparison'
        ? `Verifier score (${output.auditedTotal}/100) disagrees with rubric sum (${actualTotal}/100).`
        : `Verifier auditedTotal ($${output.auditedTotal}) disagrees with line-item sum ($${actualTotal}).`,
    );
  }
  if (!output.certified) {
    violations.push('Verification agent did not certify the allocation.');
  }
  if (actualTotal > constraints.maxBudget) {
    violations.push('Cannot certify an output exceeding ceiling constraints.');
  }

  const passed = violations.length === 0;
  return {
    passed,
    violations,
    summary: passed
      ? constraints.taskTemplate === 'proposal-comparison'
        ? `Comparison audit certified (${actualTotal}/100 winning score across ${output.constraintsChecked.length} rules).`
        : `Verification certificate confirmed ($${actualTotal.toLocaleString()} / $${constraints.maxBudget.toLocaleString()}).`
      : `Verification check failed: ${violations.join(' ')}`,
    metrics: {
      auditedTotal: actualTotal,
      certified: output.certified,
    },
  };
}
