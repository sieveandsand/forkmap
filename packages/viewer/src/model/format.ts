import type {
  ConcernKind,
  EvidenceKind,
  FidelityLevel,
  ImpactLevel,
  OptionStatus,
  ReversibilityLevel,
} from '@forkmap/core';

export const STATUS_LABEL: Record<OptionStatus, string> = {
  candidate: 'Candidate',
  recommended: 'Recommended',
  chosen: 'Chosen',
  dominated: 'Dominated',
  pruned: 'Pruned',
};

export const FIDELITY_LABEL: Record<FidelityLevel, string> = {
  L0: 'Sketch',
  L1: 'Grounded',
  L2: 'Spiked',
  L3: 'Built',
};

export const FIDELITY_DESCRIPTION: Record<FidelityLevel, string> = {
  L0: 'L0 sketch: approach, tradeoffs and failure modes reasoned out, not yet checked against the repo.',
  L1: 'L1 grounded: checked against the repository; infeasible branches are pruned with a reason.',
  L2: 'L2 spiked: a minimal implementation in an isolated worktree, with measured evidence.',
  L3: 'L3 built: implemented for real, ready as a pull request.',
};

export const FIDELITY_STEP: Record<FidelityLevel, number> = { L0: 1, L1: 2, L2: 3, L3: 4 };

export const IMPACT_LABEL: Record<ImpactLevel, string> = {
  low: 'Low impact',
  medium: 'Medium impact',
  high: 'High impact',
};

export const REVERSIBILITY_LABEL: Record<ReversibilityLevel, string> = {
  easy: 'Easy to reverse',
  moderate: 'Reversible with effort',
  hard: 'Hard to reverse',
  irreversible: 'One-way door',
};

export const EVIDENCE_LABEL: Record<EvidenceKind, string> = {
  reasoning: 'Reasoning',
  repo: 'Repo',
  spike: 'Spike',
  benchmark: 'Benchmark',
  document: 'Document',
};

export const CONCERN_LABEL: Record<ConcernKind, string> = {
  failureModes: 'Failure modes',
  operations: 'Operations',
  security: 'Security',
  migration: 'Migration',
};

export function formatScore(value: number, digits = 0): string {
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return digits > 0 ? (0).toFixed(digits) : '0';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded).toFixed(digits)}`;
}

export function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatCount(count)} ${count === 1 ? one : many}`;
}

/** "2,500", or "20,000+" when counting stopped at the enumeration limit. */
export function formatUniverseCount(ranking: { total: number; truncated: boolean }): string {
  return `${formatCount(ranking.total)}${ranking.truncated ? '+' : ''}`;
}

/**
 * "84 contenders", "12 contenders among the top 300" when only the best were ranked, or "12
 * contenders among an approximate top 300" when the search budget ran out.
 */
export function describeContenders(ranking: {
  contenders: number;
  truncated: boolean;
  approximate: boolean;
  ranked: number;
}): string {
  const count = plural(ranking.contenders, 'contender');
  if (!ranking.truncated) return count;
  return `${count} among ${ranking.approximate ? 'an approximate' : 'the'} top ${formatCount(ranking.ranked)}`;
}

/** "#3", or "≈#3" when the ranking is approximate. */
export function formatRank(rank: number, approximate: boolean): string {
  return `${approximate ? '≈' : ''}#${rank}`;
}
