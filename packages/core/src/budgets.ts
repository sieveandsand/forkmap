import type { Budget, ForkGraph, Option } from './types.js';

/** Explicit compatible units only. Unknown units are never treated as comparable, even if equal. */
const UNITS: Record<string, { dimension: string; scale: number }> = {
  ns: { dimension: 'time', scale: 1 },
  us: { dimension: 'time', scale: 1000 },
  ms: { dimension: 'time', scale: 1e6 },
  s: { dimension: 'time', scale: 1e9 },
  uA: { dimension: 'current', scale: 1 },
  mA: { dimension: 'current', scale: 1000 },
  A: { dimension: 'current', scale: 1e6 },
  uW: { dimension: 'power', scale: 1 },
  mW: { dimension: 'power', scale: 1000 },
  W: { dimension: 'power', scale: 1e6 },
  B: { dimension: 'bytes', scale: 1 },
  kB: { dimension: 'bytes', scale: 1000 },
  MB: { dimension: 'bytes', scale: 1e6 },
  KiB: { dimension: 'bytes', scale: 1024 },
  MiB: { dimension: 'bytes', scale: 1048576 },
  USD: { dimension: 'USD', scale: 1 },
  'USD/month': { dimension: 'USD/month', scale: 1 },
  'USD/unit': { dimension: 'USD/unit', scale: 1 },
  'requests/s': { dimension: 'throughput', scale: 1 },
};
export const BUDGET_UNITS = Object.keys(UNITS);
export function convertBudgetUnit(value: number, from: string, to: string): number | undefined {
  const a = UNITS[from];
  const b = UNITS[to];
  if (!a || !b || a.dimension !== b.dimension) return undefined;
  const converted = value * (a.scale / b.scale);
  return Number.isFinite(converted) && (converted !== 0 || value === 0) ? converted : undefined;
}
export interface BudgetCheck {
  budget: Budget;
  status: 'within' | 'exceeded' | 'unknown';
  reason: string;
}
/** Compare decimal quantities exactly so unit-conversion rounding cannot reject equality. */
function exactQuantity(value: number, unit: string): [bigint, bigint] {
  const [mantissa, exponent = '0'] = String(value).split('e');
  const decimals = mantissa!.split('.')[1]?.length ?? 0;
  const power = Number(exponent) - decimals;
  const coefficient = BigInt(mantissa!.replace('.', '')) * BigInt(UNITS[unit]!.scale);
  return [coefficient * 10n ** BigInt(Math.max(power, 0)), 10n ** BigInt(Math.max(-power, 0))];
}
export function checkOptionBudgets(
  graph: ForkGraph,
  decision: string,
  option: Option,
): BudgetCheck[] {
  return (graph.budgets ?? [])
    .filter((b) => b.decision === decision)
    .map((budget) => {
      const measurement = option.measurements?.find((m) => m.metric === budget.metric);
      const limit = `${budget.label}: ${budget.operator} ${budget.value} ${budget.unit}`;
      if (!measurement)
        return {
          budget,
          status: 'unknown',
          reason: `${limit} — no measurement; compliance unknown.`,
        };
      const value = convertBudgetUnit(measurement.value, measurement.unit, budget.unit);
      if (value === undefined)
        return {
          budget,
          status: 'unknown',
          reason: `${limit} — incompatible or unsupported unit ${measurement.unit}; compliance unknown.`,
        };
      if (measurement.basis === 'estimate')
        return {
          budget,
          status: 'unknown',
          reason: `${limit} — estimate ${measurement.value} ${measurement.unit}; compliance unverified.`,
        };
      const [amount, amountDenominator] = exactQuantity(measurement.value, measurement.unit);
      const [limitAmount, limitDenominator] = exactQuantity(budget.value, budget.unit);
      const difference = amount * limitDenominator - limitAmount * amountDenominator;
      const within = budget.operator === '<=' ? difference <= 0n : difference >= 0n;
      return {
        budget,
        status: within ? 'within' : 'exceeded',
        reason: `${limit} — ${measurement.basis} ${measurement.value} ${measurement.unit}${within ? ' is within this limit.' : ` violates this budget (${budget.operator === '<=' ? 'above maximum' : 'below minimum'}).`}`,
      };
    });
}
/** Derive pruning without mutating the authored graph. All solvers and viewer surfaces use this view. */
export function applyBudgets(graph: ForkGraph): ForkGraph {
  if (!graph.budgets?.length) return graph;
  return {
    ...graph,
    decisions: graph.decisions.map((decision) => ({
      ...decision,
      options: decision.options.map((option) => {
        const failures = checkOptionBudgets(graph, decision.id, option).filter(
          (check) => check.status === 'exceeded',
        );
        if (!failures.length || option.status === 'pruned') return option;
        return {
          ...option,
          status: 'pruned' as const,
          statusReason: failures.map((check) => check.reason).join(' '),
        };
      }),
    })),
  };
}
