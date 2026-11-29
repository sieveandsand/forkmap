import { END_NODE_ID, FEATURE_NODE_ID, type GraphIndex } from '@forkmap/core';
import { decisionColumns } from './layout';

/*
 * Keyboard navigation over the graph's directional model. The graph reads left to right, so the
 * horizontal axis visits its cards in flow order: the feature, each top-level decision followed by
 * the Only-if cards fanned out to its back right, then the path summary. Cards still tucked behind
 * are not drawn, so they are not stops; the front card and its options announce them instead. The
 * vertical axis stays inside the current card: its header sits above its options. Movement stops at
 * every edge; nothing wraps.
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
  // Left to right: each column's front card, then the Only-if cards fanned out behind it.
  const stops = [
    FEATURE_NODE_ID,
    ...decisionColumns(index).flatMap((column) =>
      column.filter((decisionId, i) => i === 0 || shown(decisionId)),
    ),
    END_NODE_ID,
  ];
  const decisionId = decisionFor(index, id) ?? id;
  const at = stops.indexOf(decisionId);
  if (at === -1) return undefined;
  if (key === 'ArrowLeft') return stops[at - 1];
  if (key === 'ArrowRight') return stops[at + 1];

  // Top to bottom inside the card: its header, then its options.
  const decision = index.decisions.get(decisionId);
  if (!decision) return undefined;
  const walk = [decision.id, ...decision.options.map((option) => option.id)];
  return walk[walk.indexOf(id) + (key === 'ArrowDown' ? 1 : -1)];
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
