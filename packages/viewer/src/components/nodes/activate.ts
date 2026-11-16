import { END_NODE_ID, FEATURE_NODE_ID } from '@forkmap/core';
import { useViewer } from '../../state/store';
import { revealNode } from '../Canvas';

/**
 * What clicking (or pressing Enter on) a node does. Options join the current universe and open
 * their details; while comparing, they only change universe A so the comparison stays in view.
 */
export function activateNode(id: string): void {
  const state = useViewer.getState();
  const { index } = state;
  if (!index) return;
  if (id === FEATURE_NODE_ID) {
    state.select({ kind: 'feature', id });
    return;
  }
  if (id === END_NODE_ID) {
    state.setRailOpen(true);
    state.select({ kind: 'end', id });
    return;
  }
  if (index.decisions.has(id)) {
    state.select({ kind: 'decision', id });
  }
  if (index.options.has(id)) {
    state.pick(id);
    if (state.panel !== 'compare') state.select({ kind: 'option', id });
  }
  // A panel may have just opened and narrowed the canvas: keep the node in view.
  requestAnimationFrame(() => requestAnimationFrame(() => revealNode(id)));
}
