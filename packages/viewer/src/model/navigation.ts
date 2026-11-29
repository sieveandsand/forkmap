import { END_NODE_ID, FEATURE_NODE_ID, type GraphIndex } from '@forkmap/core';
import { decisionColumns } from './layout';

/*
 * Keyboard navigation over the graph's directional model. The graph reads left to right, so the
 * horizontal axis visits its columns in flow order: the feature, every top-level decision, then the
 * path summary. The vertical axis stays inside the current column: each decision's header sits above
 * its options, and the Only-if decisions fanned out of its deck follow in the same way. Cards
 * still tucked behind are skipped. Movement stops at every edge; nothing wraps.
 */

export type NavigationKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown';

/** Whether a decision's card is on screen; tucked deck cards are not. */
export type IsShown = (decisionId: string) => boolean;

const everyCard: IsShown = () => true;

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
  shown: IsShown = everyCard,
): string | undefined {
  // Each column is entered at its front card: the feature, a top-level decision, or the summary.
  const stops = [[FEATURE_NODE_ID], ...decisionColumns(index), [END_NODE_ID]];
  const decisionId = decisionFor(index, id);
  const column = stops.findIndex((stack) => stack.includes(decisionId ?? id));
  if (column === -1) return undefined;
  if (key === 'ArrowLeft') return stops[column - 1]?.[0];
  if (key === 'ArrowRight') return stops[column + 1]?.[0];

  // Top to bottom: each card shown in the column, its header followed by its options.
  const walk = (stops[column] as string[])
    .filter((stacked, i) => i === 0 || shown(stacked))
    .flatMap((stacked) => [
      stacked,
      ...(index.decisions.get(stacked)?.options.map((option) => option.id) ?? []),
    ]);
  const at = walk.indexOf(id);
  if (at === -1) return undefined;
  return walk[key === 'ArrowDown' ? at + 1 : at - 1];
}

/** Where keyboard navigation starts when focus is outside the graph. */
export function navigationStart(
  index: GraphIndex,
  preferred?: string | null,
  shown: IsShown = everyCard,
): string {
  if (preferred && (preferred === FEATURE_NODE_ID || preferred === END_NODE_ID)) return preferred;
  const decisionId = preferred ? decisionFor(index, preferred) : undefined;
  if (preferred && decisionId !== undefined) {
    if (!index.parentOf.has(decisionId) || shown(decisionId)) return preferred;
  }
  return index.sequence[0] ?? FEATURE_NODE_ID;
}
