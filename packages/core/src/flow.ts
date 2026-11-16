import { ancestorsOf, type GraphIndex } from './graph.js';
import { activeDecisions } from './universe.js';
import type { DecisionId, OptionId, Universe } from './types.js';

/** Synthetic node ids for the start and end of the flow. Graph ids cannot start with "_". */
export const FEATURE_NODE_ID = '__feature';
export const END_NODE_ID = '__end';

export type FlowEdgeKind = 'start' | 'branch' | 'continue' | 'end';

export interface FlowEdge {
  id: string;
  source: string;
  target: string;
  /**
   * `start`: feature to first decision. `branch`: decision to one of its options.
   * `continue`: option to the next decision that can follow it. `end`: option to the end.
   */
  kind: FlowEdgeKind;
  /** The source option unlocks the target conditional decision. */
  unlocks: boolean;
}

export function flowEdgeId(source: string, target: string): string {
  return `${source}->${target}`;
}

/**
 * The decision lattice: feature → decision → options → next decision → … → end. Every path
 * from the feature to the end that respects conditional decisions is a candidate universe;
 * constraints then decide which of them are consistent. Pruned options are dead ends.
 */
export function flowEdges(index: GraphIndex): FlowEdge[] {
  const edges = new Map<string, FlowEdge>();
  const add = (source: string, target: string, kind: FlowEdgeKind, unlocks = false) => {
    const id = flowEdgeId(source, target);
    const existing = edges.get(id);
    if (existing) {
      existing.unlocks ||= unlocks;
      return;
    }
    edges.set(id, { id, source, target, kind, unlocks });
  };

  const first = index.sequence[0];
  if (first !== undefined) add(FEATURE_NODE_ID, first, 'start');

  for (const decisionId of index.sequence) {
    const decision = index.decisions.get(decisionId);
    if (!decision) continue;
    for (const option of decision.options) {
      add(decisionId, option.id, 'branch');
      if (option.status === 'pruned') continue;
      for (const next of nextDecisions(index, decisionId, option.id)) {
        if (next === undefined) {
          add(option.id, END_NODE_ID, 'end');
        } else {
          const unlocks = index.decisions.get(next)?.appliesWhen?.includes(option.id) ?? false;
          add(option.id, next, 'continue', unlocks);
        }
      }
    }
  }
  return [...edges.values()];
}

function nextDecisions(
  index: GraphIndex,
  after: DecisionId,
  option: OptionId,
): (DecisionId | undefined)[] {
  const choices = new Map<DecisionId, OptionId[]>([[after, [option]]]);
  let child = after;
  for (const ancestor of ancestorsOf(index, after)) {
    const unlocking = (index.decisions.get(child)?.appliesWhen ?? []).filter(
      (id) => index.options.get(id)?.status !== 'pruned',
    );
    if (unlocking.length === 0) return [];
    choices.set(ancestor, unlocking);
    child = ancestor;
  }
  const next: (DecisionId | undefined)[] = [];
  for (let i = index.sequence.indexOf(after) + 1; i < index.sequence.length; i++) {
    const candidate = index.sequence[i] as DecisionId;
    const parent = index.parentOf.get(candidate);
    if (parent === undefined) {
      next.push(candidate);
      return next;
    }
    const remaining = choices.get(parent);
    if (!remaining) continue;
    const unlocking = index.decisions.get(candidate)?.appliesWhen ?? [];
    if (remaining.some((id) => unlocking.includes(id))) next.push(candidate);
    const skipped = remaining.filter((id) => !unlocking.includes(id));
    if (skipped.length === 0) return next;
    choices.set(parent, skipped);
  }
  next.push(undefined);
  return next;
}

export interface UniversePath {
  /** Node ids from the feature node to the end node. */
  nodes: string[];
  /** Edge ids along the path, matching {@link flowEdges}. */
  edges: string[];
}

/** The path a universe takes through the flow graph. */
export function universePath(index: GraphIndex, universe: Universe): UniversePath {
  const nodes: string[] = [FEATURE_NODE_ID];
  for (const decision of activeDecisions(index, universe.choices)) {
    const option = universe.choices[decision];
    nodes.push(decision);
    if (option === undefined) break;
    nodes.push(option);
  }
  const last = nodes[nodes.length - 1];
  if (last !== undefined && index.options.has(last)) nodes.push(END_NODE_ID);
  const edges: string[] = [];
  for (let i = 1; i < nodes.length; i++) {
    edges.push(flowEdgeId(nodes[i - 1] as string, nodes[i] as string));
  }
  return { nodes, edges };
}
