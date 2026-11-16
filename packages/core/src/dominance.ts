import { applyBudgets } from './budgets.js';
import type { DecisionId, ForkGraph, Option, OptionId } from './types.js';

export interface DominanceFinding {
  decision: DecisionId;
  option: OptionId;
  /** Options of the same decision that are at least as good on every axis and better on one. */
  by: OptionId[];
}

/** Score of an option on an axis; an axis without a tradeoff counts as neutral (0). */
export function axisScore(option: Option, axis: string): number {
  return option.tradeoffs.find((tradeoff) => tradeoff.axis === axis)?.score ?? 0;
}

/**
 * Find options that another live option of the same decision beats on every priority axis.
 * Pruned options neither dominate nor get reported.
 */
export function computeDominance(graph: ForkGraph): DominanceFinding[] {
  graph = applyBudgets(graph);
  const axes = graph.priorities.map((priority) => priority.axis);
  const findings: DominanceFinding[] = [];
  for (const decision of graph.decisions) {
    const live = decision.options.filter((option) => option.status !== 'pruned');
    for (const option of live) {
      const by = live
        .filter((other) => other.id !== option.id && dominates(other, option, axes))
        .map((other) => other.id);
      if (by.length > 0) findings.push({ decision: decision.id, option: option.id, by });
    }
  }
  return findings;
}

function dominates(a: Option, b: Option, axes: readonly string[]): boolean {
  let strictlyBetter = false;
  for (const axis of axes) {
    const sa = axisScore(a, axis);
    const sb = axisScore(b, axis);
    if (sa < sb) return false;
    if (sa > sb) strictlyBetter = true;
  }
  return strictlyBetter;
}
