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

export interface EnumerateOptions {
  /** Include pruned options. Off by default: a pruned option cannot be part of a real universe. */
  includePruned?: boolean;
  /** Include dominated options. On by default. */
  includeDominated?: boolean;
  /** Stop after this many universes. Defaults to 20,000. */
  limit?: number;
}

export interface Enumeration {
  universes: Universe[];
  /** True when the limit stopped the enumeration early. */
  truncated: boolean;
}

/**
 * Enumerate every consistent universe: complete paths through the graph that take exactly one
 * option per applicable decision and violate no constraint.
 */
export function enumerateUniverses(index: GraphIndex, options: EnumerateOptions = {}): Enumeration {
  const { includePruned = false, includeDominated = true, limit = 20_000 } = options;
  const universes: Universe[] = [];
  let truncated = false;
  const choices: Record<DecisionId, OptionId> = {};
  const settled = new Set<DecisionId>();
  const sequence = index.sequence;

  const allowed = (option: Option): boolean =>
    (includePruned || option.status !== 'pruned') &&
    (includeDominated || option.status !== 'dominated');

  const step = (position: number): void => {
    if (truncated) return;
    if (position === sequence.length) {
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
      if (!allowed(option)) continue;
      choices[id] = option.id;
      if (constraintViolations(index, choices, settled).length === 0) step(position + 1);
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
  /** Search step budget before falling back to a greedy fill. Defaults to 50,000. */
  budget?: number;
}

export interface SolveResult {
  universe: Universe;
  consistent: boolean;
  violations: ConstraintViolation[];
  /** Picks that had no effect because their decision does not apply or the option is pruned. */
  ignoredPicks: DecisionId[];
}

/**
 * Complete a universe from picks. Each unpicked decision takes its most preferred option that
 * keeps the universe consistent. If the picks themselves conflict, the result keeps them and
 * reports the violations.
 */
export function solveUniverse(index: GraphIndex, options: SolveOptions = {}): SolveResult {
  const picks = options.picks ?? {};
  let budget = options.budget ?? 50_000;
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
    if (position === sequence.length) return true;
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

/** The universe forkmap highlights by default: chosen and recommended options, best fit elsewhere. */
export function recommendedUniverse(index: GraphIndex): SolveResult {
  return solveUniverse(index);
}

export interface RankedUniverse {
  key: string;
  universe: Universe;
  score: UniverseScore;
  /** 1-based position after sorting by weighted score. */
  rank: number;
  /** Not beaten on every axis by another universe: one of the real contenders. */
  contender: boolean;
}

export interface Ranking {
  universes: RankedUniverse[];
  truncated: boolean;
  contenders: number;
}

function preferenceCount(index: GraphIndex, universe: Universe): number {
  let count = 0;
  for (const option of Object.values(universe.choices)) {
    const status = index.options.get(option)?.status;
    if (status === 'chosen') count += 2;
    else if (status === 'recommended') count += 1;
  }
  return count;
}

/** Enumerate, score, and rank universes by the project's weighted priorities. */
export function rankUniverses(index: GraphIndex, options: EnumerateOptions = {}): Ranking {
  const { universes, truncated } = enumerateUniverses(index, options);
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
  return { universes: ranked, truncated, contenders: frontier.length };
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
