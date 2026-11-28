import {
  activeDecisions,
  compareUniverses,
  CONCERN_KINDS,
  scoreUniverse,
  universeBudgetChecks,
  universeKey,
  type DecisionDiff,
  type GraphIndex,
  type SolveResult,
  type Universe,
} from '@forkmap/core';
import type { RankingSummary } from './analysis';
import { formatCount, formatRank, formatUniverseCount, plural } from './format';

/** Match the rail: newly applicable decisions count; dropped decisions are listed separately. */
function changedDecisions(diffs: DecisionDiff[]) {
  return diffs.filter((diff) => diff.kind === 'different' || diff.kind === 'only-b');
}

export function changesFromRecommended(
  index: GraphIndex,
  recommended: Universe,
  current: Universe,
) {
  return changedDecisions(compareUniverses(index, recommended, current).decisions);
}

export function summarizePath({
  index,
  current,
  recommended,
  ranking,
  picks,
}: {
  index: GraphIndex;
  current: SolveResult;
  recommended: Universe;
  ranking: RankingSummary | null;
  picks: Readonly<Record<string, string>>;
}) {
  const active = activeDecisions(index, current.universe.choices);
  const activeSet = new Set(active);
  const diffs = compareUniverses(index, recommended, current.universe).decisions;
  const changes = changedDecisions(diffs);
  const steps = active.map((id) => {
    const decision = index.decisions.get(id)!;
    const option = index.options.get(current.universe.choices[id] ?? '');
    const diff = changes.find((change) => change.decision === id);
    return {
      decision,
      option,
      change: diff?.kind,
      was: diff?.a ? index.options.get(diff.a) : undefined,
      source: option && picks[id] === option.id ? ('pick' as const) : ('solver' as const),
    };
  });
  const missing = steps.filter((step) => !step.option);
  const key = universeKey(index, current.universe);
  const state = missing.length
    ? 'incomplete'
    : !current.consistent
      ? 'inconsistent'
      : ranking?.total === 1 && !ranking.truncated
        ? 'only'
        : key === universeKey(index, recommended)
          ? 'recommended'
          : 'custom';
  // Partial or inconsistent sums must not look like a viable path's benefits.
  const score =
    current.consistent && !missing.length ? scoreUniverse(index, current.universe) : null;
  const entry = score
    ? (ranking?.top.find((u) => u.key === key) ?? ranking?.topContenders.find((u) => u.key === key))
    : undefined;
  const standing =
    !score || !ranking || state === 'only'
      ? ''
      : entry
        ? `${formatRank(entry.rank, ranking.approximate)} of ${formatUniverseCount(ranking)}`
        : `outside the ${ranking.approximate ? 'approximate ' : ''}top ${formatCount(ranking.top.length)}`;
  const pickedChanges = steps.filter((step) => step.change && step.source === 'pick').length;
  const budgets = universeBudgetChecks(index, current.universe);
  const dominated = steps.flatMap((step) =>
    step.option?.status === 'dominated' ? [step.option] : [],
  );
  const concerns = steps.flatMap(({ option }) =>
    option
      ? CONCERN_KINDS.flatMap((kind) =>
          (option.concerns?.[kind] ?? []).map((text) => ({ kind, option, text })),
        )
      : [],
  );
  const flags = [
    dominated.length ? plural(dominated.length, 'dominated pick') : '',
    budgets.some((b) => b.status === 'unknown')
      ? `${plural(budgets.filter((b) => b.status === 'unknown').length, 'budget check')} unverified`
      : '',
    concerns.length ? plural(concerns.length, 'concern') : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const headline =
    state === 'incomplete'
      ? 'No complete path'
      : state === 'inconsistent'
        ? 'Inconsistent picks'
        : state === 'only'
          ? 'The only path'
          : state === 'recommended'
            ? 'Recommended path'
            : `Custom path · ${plural(changes.length, 'change')}`;
  return {
    state,
    headline,
    steps,
    missing,
    changes,
    inactive: index.sequence.filter((id) => !activeSet.has(id)),
    dropped: diffs.filter((diff) => diff.kind === 'only-a').map((diff) => diff.decision),
    changeCount: changes.length,
    pickedChanges,
    followOnChanges: changes.length - pickedChanges,
    score,
    gains: (score?.axes ?? [])
      .filter((a) => a.score > 0)
      .sort((a, b) => b.weight * b.score - a.weight * a.score)
      .slice(0, 2),
    costs: (score?.axes ?? [])
      .filter((a) => a.score < 0)
      .sort((a, b) => a.weight * a.score - b.weight * b.score)
      .slice(0, 2),
    standing,
    rank: entry?.rank,
    contender: entry?.contender,
    dominated,
    concerns,
    budgets,
    flags,
    violations: current.violations,
  };
}

export type PathSummary = ReturnType<typeof summarizePath>;
