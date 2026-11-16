import type { Decision, ForkGraph, Option, OptionStatus } from '../src/index.js';

type OptionSpec = {
  id: string;
  status?: OptionStatus;
  scores?: Record<string, number>;
  statusReason?: string;
};

export function option(spec: OptionSpec): Option {
  const status = spec.status ?? 'candidate';
  const result: Option = {
    id: spec.id,
    title: `Option ${spec.id}`,
    summary: `Summary of ${spec.id}`,
    fidelity: 'L0',
    status,
    tradeoffs: Object.entries(spec.scores ?? {}).map(([axis, score]) => ({
      axis,
      score,
      claim: `${spec.id} on ${axis}`,
      evidence: [{ kind: 'reasoning', ref: 'test' }],
    })),
  };
  const reason =
    spec.statusReason ??
    (status === 'pruned' || status === 'dominated' ? 'test reason' : undefined);
  if (reason !== undefined) result.statusReason = reason;
  return result;
}

export function decision(
  id: string,
  options: (OptionSpec | string)[],
  appliesWhen?: string[],
): Decision {
  const result: Decision = {
    id,
    title: `Decision ${id}`,
    question: `What about ${id}?`,
    whyItMatters: 'Because tests.',
    impact: 'high',
    reversibility: 'hard',
    options: options.map((spec) => option(typeof spec === 'string' ? { id: spec } : spec)),
  };
  if (appliesWhen) result.appliesWhen = appliesWhen;
  return result;
}

export function graph(decisions: Decision[], extra: Partial<ForkGraph> = {}): ForkGraph {
  return {
    schema: 'forkmap.graph/v2',
    id: 'test-graph',
    title: 'Test graph',
    feature: { request: 'Build the thing' },
    priorities: [
      { axis: 'speed', category: 'performance', label: 'Speed', weight: 2 },
      { axis: 'safety', category: 'correctness-safety', label: 'Safety', weight: 1 },
    ],
    decisions,
    ...extra,
  };
}
