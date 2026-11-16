import type {
  Constraint,
  Decision,
  DecisionId,
  ForkGraph,
  Option,
  OptionId,
  Priority,
} from './types.js';

/** Lookup tables over a validated graph. Build once per graph with {@link indexGraph}. */
export interface GraphIndex {
  graph: ForkGraph;
  decisions: Map<DecisionId, Decision>;
  options: Map<OptionId, Option>;
  /** Owning decision of every option. */
  decisionOf: Map<OptionId, DecisionId>;
  /** For a conditional decision, the decision whose options unlock it. */
  parentOf: Map<DecisionId, DecisionId>;
  /** Conditional decisions unlocked by each decision's options, in file order. */
  childrenOf: Map<DecisionId, DecisionId[]>;
  /**
   * Decisions in flow order: each top-level decision in file order, directly followed by the
   * conditional decisions nested under it (depth first). Parents always precede children.
   */
  sequence: DecisionId[];
  constraints: Constraint[];
  priorities: Priority[];
}

export function indexGraph(graph: ForkGraph): GraphIndex {
  const decisions = new Map<DecisionId, Decision>();
  const options = new Map<OptionId, Option>();
  const decisionOf = new Map<OptionId, DecisionId>();
  for (const decision of graph.decisions) {
    decisions.set(decision.id, decision);
    for (const option of decision.options) {
      options.set(option.id, option);
      decisionOf.set(option.id, decision.id);
    }
  }

  const parentOf = new Map<DecisionId, DecisionId>();
  const childrenOf = new Map<DecisionId, DecisionId[]>();
  for (const decision of graph.decisions) {
    const unlock = decision.appliesWhen?.[0];
    if (unlock === undefined) continue;
    const parent = decisionOf.get(unlock);
    if (parent === undefined) continue;
    parentOf.set(decision.id, parent);
    const siblings = childrenOf.get(parent) ?? [];
    siblings.push(decision.id);
    childrenOf.set(parent, siblings);
  }

  const sequence: DecisionId[] = [];
  const visit = (id: DecisionId, trail: Set<DecisionId>): void => {
    if (trail.has(id)) return;
    trail.add(id);
    sequence.push(id);
    for (const child of childrenOf.get(id) ?? []) visit(child, trail);
  };
  const seen = new Set<DecisionId>();
  for (const decision of graph.decisions) {
    if (!parentOf.has(decision.id)) visit(decision.id, seen);
  }

  return {
    graph,
    decisions,
    options,
    decisionOf,
    parentOf,
    childrenOf,
    sequence,
    constraints: graph.constraints ?? [],
    priorities: graph.priorities,
  };
}

export function getDecision(index: GraphIndex, id: DecisionId): Decision {
  const decision = index.decisions.get(id);
  if (!decision) throw new Error(`Unknown decision "${id}"`);
  return decision;
}

export function getOption(index: GraphIndex, id: OptionId): Option {
  const option = index.options.get(id);
  if (!option) throw new Error(`Unknown option "${id}"`);
  return option;
}

/** Ancestors of a decision, nearest first. */
export function ancestorsOf(index: GraphIndex, id: DecisionId): DecisionId[] {
  const chain: DecisionId[] = [];
  let current = index.parentOf.get(id);
  while (current !== undefined && !chain.includes(current)) {
    chain.push(current);
    current = index.parentOf.get(current);
  }
  return chain;
}

/** Whether a decision applies given (possibly partial) choices. Parents must be decided first. */
export function isDecisionActive(
  index: GraphIndex,
  id: DecisionId,
  choices: Readonly<Record<DecisionId, OptionId>>,
): boolean {
  const decision = index.decisions.get(id);
  if (!decision) return false;
  if (!decision.appliesWhen) return true;
  const parent = index.parentOf.get(id);
  if (parent === undefined) return false;
  if (!isDecisionActive(index, parent, choices)) return false;
  const chosen = choices[parent];
  return chosen !== undefined && decision.appliesWhen.includes(chosen);
}
