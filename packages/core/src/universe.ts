import { checkOptionBudgets, type BudgetCheck } from './budgets.js';
import { axisScore } from './dominance.js';
import { isDecisionActive, type GraphIndex } from './graph.js';
import type { Constraint, DecisionId, Option, OptionId, OptionStatus, Universe } from './types.js';

export interface ConstraintViolation {
  constraint: Constraint;
  message: string;
}

export interface UniverseCheck {
  /** Every applicable decision has a choice. */
  complete: boolean;
  /** Complete, every choice is a live option of its decision, and no constraint is violated. */
  consistent: boolean;
  missing: DecisionId[];
  /** Choices for decisions that do not apply in this universe. */
  extraneous: DecisionId[];
  /** Choices naming an unknown, foreign, or pruned option. */
  invalid: DecisionId[];
  violations: ConstraintViolation[];
}

/** Applicable decisions for the given choices, in flow order. */
export function activeDecisions(
  index: GraphIndex,
  choices: Readonly<Record<DecisionId, OptionId>>,
): DecisionId[] {
  return index.sequence.filter((id) => isDecisionActive(index, id, choices));
}

/** Drop choices for decisions that do not apply. */
export function normalizeChoices(
  index: GraphIndex,
  choices: Readonly<Record<DecisionId, OptionId>>,
): Record<DecisionId, OptionId> {
  const out: Record<DecisionId, OptionId> = {};
  for (const id of activeDecisions(index, choices)) {
    const option = choices[id];
    if (option !== undefined) out[id] = option;
  }
  return out;
}

/** Stable identity for a universe: its chosen options in flow order. */
export function universeKey(index: GraphIndex, universe: Universe): string {
  return activeDecisions(index, universe.choices)
    .map((id) => universe.choices[id] ?? '?')
    .join('|');
}

function describeOption(index: GraphIndex, id: OptionId): string {
  return index.options.get(id)?.title ?? id;
}

/**
 * Constraints violated by the choices. `settled` lists decisions whose outcome is final; a
 * `requires` constraint only fails once every target decision is settled. Omit it to treat the
 * choices as a complete universe.
 */
export function constraintViolations(
  index: GraphIndex,
  choices: Readonly<Record<DecisionId, OptionId>>,
  settled?: ReadonlySet<DecisionId>,
): ConstraintViolation[] {
  const chosen = new Set(Object.values(choices));
  const violations: ConstraintViolation[] = [];
  for (const constraint of index.constraints) {
    if (!chosen.has(constraint.from)) continue;
    const from = describeOption(index, constraint.from);
    if (constraint.kind === 'excludes') {
      const hit = constraint.to.find((id) => chosen.has(id));
      if (hit !== undefined) {
        violations.push({
          constraint,
          message: `${from} excludes ${describeOption(index, hit)}: ${constraint.reason}`,
        });
      }
    } else if (!constraint.to.some((id) => chosen.has(id))) {
      const final =
        settled === undefined ||
        constraint.to.every((id) => {
          const decision = index.decisionOf.get(id);
          return decision === undefined || settled.has(decision);
        });
      if (final) {
        const targets = constraint.to.map((id) => describeOption(index, id)).join(' or ');
        violations.push({
          constraint,
          message: `${from} requires ${targets}: ${constraint.reason}`,
        });
      }
    }
  }
  return violations;
}

/** Checks only measurements on selected, active options; absent decisions cannot prove compliance. */
export function universeBudgetChecks(index: GraphIndex, universe: Universe): BudgetCheck[] {
  return activeDecisions(index, universe.choices).flatMap((decision) => {
    const option = index.options.get(universe.choices[decision] ?? '');
    if (option && index.decisionOf.get(option.id) === decision)
      return checkOptionBudgets(index.graph, decision, option);
    return (index.graph.budgets ?? [])
      .filter((b) => b.decision === decision)
      .map((budget) => ({
        budget,
        status: 'unknown' as const,
        reason: `${budget.label}: no selected option; compliance unknown.`,
      }));
  });
}

export function checkUniverse(index: GraphIndex, universe: Universe): UniverseCheck {
  const active = activeDecisions(index, universe.choices);
  const activeSet = new Set(active);
  const missing = active.filter((id) => universe.choices[id] === undefined);
  const extraneous = Object.keys(universe.choices).filter((id) => !activeSet.has(id));
  const invalid = active.filter((id) => {
    const option = universe.choices[id];
    if (option === undefined) return false;
    return index.decisionOf.get(option) !== id || index.options.get(option)?.status === 'pruned';
  });
  const violations = constraintViolations(index, normalizeChoices(index, universe.choices));
  const complete = missing.length === 0;
  return {
    complete,
    consistent: complete && invalid.length === 0 && violations.length === 0,
    missing,
    extraneous,
    invalid,
    violations,
  };
}

function constraintBounds(index: GraphIndex) {
  const rulesOut = new Map<OptionId, OptionId[]>();
  const narrows = new Map<OptionId, { decision: DecisionId; targets: OptionId[] }[]>();
  const ruleOut = (option: OptionId, other: OptionId) =>
    rulesOut.set(option, [...(rulesOut.get(option) ?? []), other]);
  for (const constraint of index.constraints) {
    if (constraint.kind === 'excludes') {
      for (const to of constraint.to) {
        ruleOut(constraint.from, to);
        ruleOut(to, constraint.from);
      }
      continue;
    }
    const decisions = new Set(constraint.to.map((id) => index.decisionOf.get(id)));
    const [decision] = decisions;
    if (decisions.size !== 1 || decision === undefined) continue;
    const targets = [...new Set(constraint.to)];
    narrows.set(constraint.from, [...(narrows.get(constraint.from) ?? []), { decision, targets }]);
    for (const option of index.decisions.get(decision)?.options ?? []) {
      if (!targets.includes(option.id)) ruleOut(option.id, constraint.from);
    }
  }
  const blocked = new Map<OptionId, number>();
  const required = new Map<DecisionId, number>();
  const meets = new Map<OptionId, number>();
  const bump = <K>(map: Map<K, number>, key: K, by: number) =>
    map.set(key, (map.get(key) ?? 0) + by);
  const apply = (option: OptionId, by: 1 | -1) => {
    for (const other of rulesOut.get(option) ?? []) bump(blocked, other, by);
    for (const { decision, targets } of narrows.get(option) ?? []) {
      bump(required, decision, by);
      for (const target of targets) bump(meets, target, by);
    }
  };

  const needed = (decision: DecisionId) => required.get(decision) ?? 0;
  const allows = (option: OptionId, decision: DecisionId) =>
    (blocked.get(option) ?? 0) === 0 && (meets.get(option) ?? 0) >= needed(decision);
  return { apply, needed, allows };
}

export interface EnumerateOptions {
  /** Stop after this many universes. Defaults to 20,000. */
  limit?: number;
}

export interface Enumeration {
  universes: Universe[];
  truncated: boolean;
}

/**
 * Enumerate consistent universes: complete paths through the graph that take exactly one
 * option per applicable decision and violate no constraint. `truncated` means the result limit
 * or work budget stopped enumeration; the returned count is then only a lower bound.
 */
export function enumerateUniverses(index: GraphIndex, options: EnumerateOptions = {}): Enumeration {
  const { limit = 20_000 } = options;
  const universes: Universe[] = [];
  let truncated = false;
  const choices: Record<DecisionId, OptionId> = {};
  const settled = new Set<DecisionId>();
  const sequence = index.sequence;
  const { apply, needed, allows } = constraintBounds(index);
  let budget = 200_000;

  const step = (position: number): void => {
    if (truncated) return;
    if (budget-- <= 0) {
      truncated = true;
      return;
    }
    if (constraintViolations(index, choices, settled).length > 0) return;
    for (let i = position; i < sequence.length; i++) {
      const remaining = sequence[i] as DecisionId;
      if (needed(remaining) === 0) continue;
      if (
        !index.decisions
          .get(remaining)
          ?.options.some((option) => option.status !== 'pruned' && allows(option.id, remaining))
      ) {
        return;
      }
    }
    if (position === sequence.length) {
      if (constraintViolations(index, choices).length > 0) return;
      if (universes.length >= limit) {
        truncated = true;
        return;
      }
      universes.push({ choices: { ...choices } });
      return;
    }
    const id = sequence[position] as DecisionId;
    settled.add(id);
    if (!isDecisionActive(index, id, choices)) {
      step(position + 1);
      settled.delete(id);
      return;
    }
    const decision = index.decisions.get(id);
    for (const option of decision?.options ?? []) {
      if (option.status === 'pruned' || !allows(option.id, id)) continue;
      choices[id] = option.id;
      apply(option.id, 1);
      step(position + 1);
      apply(option.id, -1);
      delete choices[id];
      if (truncated) break;
    }
    settled.delete(id);
  };

  step(0);
  return { universes, truncated };
}

export interface AxisTotal {
  axis: string;
  label: string;
  weight: number;
  score: number;
  contributions: { decision: DecisionId; option: OptionId; score: number }[];
}

export interface UniverseScore {
  axes: AxisTotal[];
  /** Weighted mean of axis totals using the graph's priority weights. */
  weighted: number;
}

function totalWeight(index: GraphIndex): number {
  return index.priorities.reduce((sum, priority) => sum + priority.weight, 0) || 1;
}

/** Weighted score of a single option, on the same scale as one decision's universe contribution. */
export function optionScore(index: GraphIndex, option: Option): number {
  const weighted = index.priorities.reduce(
    (sum, priority) => sum + priority.weight * axisScore(option, priority.axis),
    0,
  );
  return weighted / totalWeight(index);
}

export function scoreUniverse(index: GraphIndex, universe: Universe): UniverseScore {
  const active = activeDecisions(index, universe.choices);
  const axes: AxisTotal[] = index.priorities.map((priority) => {
    const contributions: AxisTotal['contributions'] = [];
    let score = 0;
    for (const decision of active) {
      const optionId = universe.choices[decision];
      const option = optionId === undefined ? undefined : index.options.get(optionId);
      if (!option) continue;
      const value = axisScore(option, priority.axis);
      score += value;
      if (value !== 0) contributions.push({ decision, option: option.id, score: value });
    }
    return {
      axis: priority.axis,
      label: priority.label,
      weight: priority.weight,
      score,
      contributions,
    };
  });
  const weighted =
    axes.reduce((sum, axis) => sum + axis.weight * axis.score, 0) / totalWeight(index);
  return { axes, weighted };
}

const STATUS_PREFERENCE: Record<OptionStatus, number> = {
  chosen: 0,
  recommended: 1,
  candidate: 2,
  dominated: 3,
  pruned: 4,
};

/** Live options of a decision, most preferred first: chosen, recommended, then by weighted score. */
export function preferredOptions(index: GraphIndex, decision: DecisionId): Option[] {
  const options = index.decisions.get(decision)?.options ?? [];
  return options
    .filter((option) => option.status !== 'pruned')
    .map((option, order) => ({ option, order, score: optionScore(index, option) }))
    .sort(
      (a, b) =>
        STATUS_PREFERENCE[a.option.status] - STATUS_PREFERENCE[b.option.status] ||
        b.score - a.score ||
        a.order - b.order,
    )
    .map((entry) => entry.option);
}

export interface SolveOptions {
  /** Options the user has picked, by decision. Picks for decisions that do not apply are ignored. */
  picks?: Readonly<Record<DecisionId, OptionId>>;
}

/** Search steps {@link solveUniverse} takes before falling back to a greedy fill. */
const SOLVE_BUDGET = 50_000;

export interface SolveResult {
  universe: Universe;
  consistent: boolean;
  violations: ConstraintViolation[];
  /** Picks that had no effect because their decision does not apply or the option is pruned. */
  ignoredPicks: DecisionId[];
}

/**
 * Complete a universe from picks. Each unpicked decision takes its most preferred option that
 * keeps the universe consistent. If no solution is found within the budget, keep valid picks
 * and fill greedily; `consistent` is false and `violations` lists any broken constraints.
 */
export function solveUniverse(index: GraphIndex, options: SolveOptions = {}): SolveResult {
  const picks = options.picks ?? {};
  let budget = SOLVE_BUDGET;
  const sequence = index.sequence;
  const validPick = (decision: DecisionId): OptionId | undefined => {
    const pick = picks[decision];
    if (pick === undefined) return undefined;
    const option = index.options.get(pick);
    if (!option || index.decisionOf.get(pick) !== decision || option.status === 'pruned') {
      return undefined;
    }
    return pick;
  };
  const candidatesFor = (decision: DecisionId): OptionId[] => {
    const pick = validPick(decision);
    return pick !== undefined ? [pick] : preferredOptions(index, decision).map((o) => o.id);
  };

  const choices: Record<DecisionId, OptionId> = {};
  const settled = new Set<DecisionId>();
  const search = (position: number): boolean => {
    if (position === sequence.length) return constraintViolations(index, choices).length === 0;
    if (budget-- <= 0) return false;
    const id = sequence[position] as DecisionId;
    settled.add(id);
    if (!isDecisionActive(index, id, choices)) {
      if (search(position + 1)) return true;
      settled.delete(id);
      return false;
    }
    for (const candidate of candidatesFor(id)) {
      choices[id] = candidate;
      if (constraintViolations(index, choices, settled).length === 0 && search(position + 1)) {
        return true;
      }
      delete choices[id];
      if (budget <= 0) break;
    }
    settled.delete(id);
    return false;
  };

  let solved = search(0);
  if (!solved) {
    // Picks conflict (or the budget ran out): keep the picks and fill the rest greedily.
    for (const key of Object.keys(choices)) delete choices[key];
    settled.clear();
    for (const id of sequence) {
      settled.add(id);
      if (!isDecisionActive(index, id, choices)) continue;
      const candidates = candidatesFor(id);
      const fit = candidates.find((candidate) => {
        choices[id] = candidate;
        const ok = constraintViolations(index, choices, settled).length === 0;
        delete choices[id];
        return ok;
      });
      const pick = fit ?? candidates[0];
      if (pick !== undefined) choices[id] = pick;
    }
    solved = false;
  }

  const universe: Universe = { choices: { ...choices } };
  const violations = constraintViolations(index, universe.choices);
  const active = new Set(activeDecisions(index, universe.choices));
  const ignoredPicks = Object.keys(picks).filter(
    (decision) => !active.has(decision) || validPick(decision) === undefined,
  );
  return { universe, consistent: violations.length === 0 && solved, violations, ignoredPicks };
}

export interface RankedUniverse {
  key: string;
  universe: Universe;
  score: UniverseScore;
  /** 1-based position after sorting by weighted score. */
  rank: number;
  /** Not dominated by another ranked universe; see {@link rankUniverses} for scope. */
  contender: boolean;
}

export interface Ranking {
  /** In rank order; see {@link rankUniverses} for search limits and approximation. */
  universes: RankedUniverse[];
  /** Lower bound on the universe count when `truncated`; otherwise the exact count. */
  total: number;
  truncated: boolean;
  /**
   * The search budget ran out while looking for the best universes: they are the best found, not
   * necessarily the best overall, so ranks and contenders are approximate.
   */
  approximate: boolean;
  /** Contenders among the ranked universes. */
  contenders: number;
}

/** How many universes {@link rankUniverses} ranks when there are too many to enumerate. */
export const TOP_UNIVERSES = 300;

const PREFERENCE: Record<OptionStatus, number> = {
  chosen: 2,
  recommended: 1,
  candidate: 0,
  dominated: 0,
  pruned: 0,
};

function preferenceCount(index: GraphIndex, universe: Universe): number {
  let count = 0;
  for (const option of Object.values(universe.choices)) {
    const status = index.options.get(option)?.status;
    if (status !== undefined) count += PREFERENCE[status];
  }
  return count;
}

/** Weighted scores are float sums; closer than this they are equal. */
const EPSILON = 1e-9;

interface Found {
  choices: Record<DecisionId, OptionId>;
  score: number;
  preference: number;
}

function ranksAhead(score: number, preference: number, other: Found): boolean {
  return (
    score > other.score + EPSILON ||
    (score >= other.score - EPSILON && preference > other.preference)
  );
}

/** Search steps {@link bestUniverses} takes before settling for the best universes found so far. */
const RANK_BUDGET = 200_000;

interface Best {
  universes: Universe[];
  /** The budget ran out before the search finished. */
  exhausted: boolean;
}

/**
 * The best `count` consistent universes by weighted score, then by chosen and recommended
 * options. Branch and bound in flow order: a branch is cut once even the best remaining option of
 * every later decision, leaving out options the choices so far rule out, could not rank it ahead
 * of the current `count`-th universe.
 */
function bestUniverses(index: GraphIndex, count: number): Best {
  const sequence = index.sequence;
  const candidates = sequence.map((id) =>
    (index.decisions.get(id)?.options ?? [])
      .filter((option) => option.status !== 'pruned')
      .map((option) => ({
        id: option.id,
        score: optionScore(index, option),
        preference: PREFERENCE[option.status],
      }))
      .sort((a, b) => b.score - a.score || b.preference - a.preference),
  );
  const conditional = sequence.map((id) => index.decisions.get(id)?.appliesWhen !== undefined);

  const { apply, needed, allows } = constraintBounds(index);

  // The most the decisions from `position` on can still add. A conditional decision may not apply
  // at all, unless a chosen option requires one of its options.
  const bound = (position: number): { score: number; preference: number } => {
    let score = 0;
    let preference = 0;
    for (let i = position; i < sequence.length; i++) {
      const need = needed(sequence[i] as DecisionId);
      let most = need === 0 && conditional[i] ? 0 : -Infinity;
      let prefer = most;
      for (const option of candidates[i] ?? []) {
        if (!allows(option.id, sequence[i] as DecisionId)) continue;
        most = Math.max(most, option.score);
        prefer = Math.max(prefer, option.preference);
      }
      score += most;
      preference += prefer;
    }
    return { score, preference };
  };

  const best: Found[] = [];
  const choices: Record<DecisionId, OptionId> = {};
  const settled = new Set<DecisionId>();
  let budget = RANK_BUDGET;
  let exhausted = false;

  const step = (position: number, score: number, preference: number): void => {
    if (budget === 0) {
      exhausted = true;
      return;
    }
    budget--;
    const last = best.length >= count ? best[best.length - 1] : undefined;
    const reach = bound(position);
    if (reach.score === -Infinity) return;
    if (last && !ranksAhead(score + reach.score, preference + reach.preference, last)) return;
    if (position === sequence.length) {
      if (constraintViolations(index, choices).length > 0) return;
      const at = best.findIndex((other) => ranksAhead(score, preference, other));
      best.splice(at === -1 ? best.length : at, 0, { choices: { ...choices }, score, preference });
      if (best.length > count) best.pop();
      return;
    }
    const id = sequence[position] as DecisionId;
    settled.add(id);
    if (!isDecisionActive(index, id, choices)) {
      step(position + 1, score, preference);
    } else {
      for (const option of candidates[position] ?? []) {
        choices[id] = option.id;
        if (constraintViolations(index, choices, settled).length === 0) {
          apply(option.id, 1);
          step(position + 1, score + option.score, preference + option.preference);
          apply(option.id, -1);
        }
        delete choices[id];
        if (exhausted) break;
      }
    }
    settled.delete(id);
  };

  step(0, 0, 0);
  return { universes: best.map((found) => ({ choices: found.choices })), exhausted };
}

/**
 * Rank universes by the project's weighted priorities and mark the Pareto contenders. When
 * enumeration hits its result limit or work budget, rank up to {@link TOP_UNIVERSES} best results.
 * A universe that beats another on every axis also outscores it, so a contender among the best
 * is a contender overall;
 * only the contender count is partial. If the search budget runs out first, the ranking is the
 * best universes found and is marked `approximate`.
 */
export function rankUniverses(index: GraphIndex): Ranking {
  const enumeration = enumerateUniverses(index);
  const { universes, exhausted } = enumeration.truncated
    ? bestUniverses(index, TOP_UNIVERSES)
    : { universes: enumeration.universes, exhausted: false };
  const scored = universes.map((universe) => ({
    key: universeKey(index, universe),
    universe,
    score: scoreUniverse(index, universe),
    preference: preferenceCount(index, universe),
  }));
  scored.sort(
    (a, b) =>
      b.score.weighted - a.score.weighted ||
      b.preference - a.preference ||
      (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );

  // Pareto frontier: with positive weights, anything that dominates a universe sorts before it.
  const frontier: number[][] = [];
  const ranked: RankedUniverse[] = scored.map((entry, i) => {
    const vector = entry.score.axes.map((axis) => axis.score);
    const dominated = frontier.some((other) => dominatesVector(other, vector));
    if (!dominated) frontier.push(vector);
    return {
      key: entry.key,
      universe: entry.universe,
      score: entry.score,
      rank: i + 1,
      contender: !dominated,
    };
  });
  return {
    universes: ranked,
    total: Math.max(enumeration.universes.length, ranked.length),
    truncated: enumeration.truncated,
    approximate: exhausted,
    contenders: frontier.length,
  };
}

function dominatesVector(a: readonly number[], b: readonly number[]): boolean {
  let strictly = false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x < y) return false;
    if (x > y) strictly = true;
  }
  return strictly;
}
