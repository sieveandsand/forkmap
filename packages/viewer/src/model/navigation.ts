import { END_NODE_ID, FEATURE_NODE_ID, type GraphIndex } from '@forkmap/core';

/*
 * Keyboard navigation over the graph's directional model. The graph reads left to right, so the
 * horizontal axis visits its columns in flow order: the feature, every decision, then the path
 * summary. The vertical axis stays inside the current decision: its header sits above its options,
 * which are stacked top to bottom. Movement stops at every edge; nothing wraps.
 */

export type NavigationKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

export function isNavigationKey(key: string): key is NavigationKey {
  return key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown';
}

/** The decision a node belongs to: itself for a decision, its owner for an option. */
export function decisionFor(index: GraphIndex, id: string): string | undefined {
  if (index.decisions.has(id)) return id;
  return index.decisionOf.get(id);
}

/** Where a navigation key moves focus from node `id`, or undefined at a boundary. */
export function navigationTarget(
  index: GraphIndex,
  id: string,
  key: NavigationKey,
): string | undefined {
  const stops = [FEATURE_NODE_ID, ...index.sequence, END_NODE_ID];
  const decisionId = decisionFor(index, id);
  const column = stops.indexOf(decisionId ?? id);
  if (column === -1) return undefined;
  if (key === 'ArrowLeft') return stops[column - 1];
  if (key === 'ArrowRight') return stops[column + 1];

  const decision = decisionId === undefined ? undefined : index.decisions.get(decisionId);
  if (!decision) return undefined;
  const at = decision.options.findIndex((option) => option.id === id);
  if (key === 'ArrowDown') return decision.options[at + 1]?.id;
  // From the first option, Up returns to the decision header above it.
  if (at === -1) return undefined;
  return at === 0 ? decision.id : decision.options[at - 1]?.id;
}

/** Where keyboard navigation starts when focus is outside the graph. */
export function navigationStart(index: GraphIndex, preferred?: string | null): string {
  if (preferred && (preferred === FEATURE_NODE_ID || preferred === END_NODE_ID)) return preferred;
  if (preferred && decisionFor(index, preferred) !== undefined) return preferred;
  return index.sequence[0] ?? FEATURE_NODE_ID;
}
