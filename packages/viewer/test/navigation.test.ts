import { END_NODE_ID, FEATURE_NODE_ID, indexGraph } from '@forkmap/core';
import { ReactFlowProvider } from '@xyflow/react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { decision, graph } from '../../core/test/helpers';
import { DecisionNode, OptionNode } from '../src/components/nodes/nodes';
import {
  isNavigationKey,
  navigationStart,
  navigationTarget,
  type NavigationKey,
} from '../src/model/navigation';
import { useViewer, type ViewerState } from '../src/state/store';
import type * as ViewerStore from '../src/state/store';

// Render nodes against the live store snapshot rather than Zustand's boot-time server snapshot.
vi.mock('../src/state/store', async (importOriginal) => {
  const original = await importOriginal<typeof ViewerStore>();
  return {
    ...original,
    useViewer: Object.assign(
      (selector: (state: ViewerState) => unknown) => selector(original.useViewer.getState()),
      original.useViewer,
    ),
  };
});

// Flow order: a, then b (conditional on a1, so it sits right after a), then c.
const index = indexGraph(
  graph([
    decision('a', ['a1', 'a2', 'a3']),
    decision('c', ['c1', 'c2']),
    decision('b', ['b1'], ['a1']),
  ]),
);
const move = (id: string, ...keys: NavigationKey[]) =>
  keys.reduce<string | undefined>((at, key) => (at ? navigationTarget(index, at, key) : at), id);

describe('horizontal movement', () => {
  it('steps across decisions in flow order, from the feature to the path summary', () => {
    expect(index.sequence).toEqual(['a', 'b', 'c']);
    const visited = [FEATURE_NODE_ID];
    for (let at = navigationTarget(index, FEATURE_NODE_ID, 'ArrowRight'); at;) {
      visited.push(at);
      at = navigationTarget(index, at, 'ArrowRight');
    }
    expect(visited).toEqual([FEATURE_NODE_ID, 'a', 'b', 'c', END_NODE_ID]);
    expect(move(END_NODE_ID, 'ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft')).toBe(
      FEATURE_NODE_ID,
    );
  });

  it('moves from an option to the neighbouring decision, not to a sibling option', () => {
    expect(navigationTarget(index, 'a3', 'ArrowRight')).toBe('b');
    expect(navigationTarget(index, 'c2', 'ArrowLeft')).toBe('b');
    expect(navigationTarget(index, 'c2', 'ArrowRight')).toBe(END_NODE_ID);
    expect(navigationTarget(index, 'a1', 'ArrowLeft')).toBe(FEATURE_NODE_ID);
  });

  it('stops at both ends instead of wrapping', () => {
    expect(navigationTarget(index, FEATURE_NODE_ID, 'ArrowLeft')).toBeUndefined();
    expect(navigationTarget(index, END_NODE_ID, 'ArrowRight')).toBeUndefined();
  });
});

describe('vertical movement', () => {
  it("walks the current decision's options top to bottom and back", () => {
    expect(move('a', 'ArrowDown')).toBe('a1');
    expect(move('a', 'ArrowDown', 'ArrowDown', 'ArrowDown')).toBe('a3');
    expect(move('a3', 'ArrowUp', 'ArrowUp')).toBe('a1');
  });

  it('returns to the decision header from the first option', () => {
    expect(navigationTarget(index, 'a1', 'ArrowUp')).toBe('a');
  });

  it('stays inside the decision at its edges', () => {
    expect(navigationTarget(index, 'a', 'ArrowUp')).toBeUndefined();
    expect(navigationTarget(index, 'a3', 'ArrowDown')).toBeUndefined();
    expect(navigationTarget(index, 'b1', 'ArrowDown')).toBeUndefined();
  });

  it('does nothing on the feature and path summary, which have no options', () => {
    for (const id of [FEATURE_NODE_ID, END_NODE_ID]) {
      expect(navigationTarget(index, id, 'ArrowUp')).toBeUndefined();
      expect(navigationTarget(index, id, 'ArrowDown')).toBeUndefined();
    }
  });
});

it('ignores unknown nodes and non-arrow keys', () => {
  expect(navigationTarget(index, 'missing', 'ArrowRight')).toBeUndefined();
  expect(isNavigationKey('ArrowLeft')).toBe(true);
  expect(isNavigationKey('Enter')).toBe(false);
});

it('starts on the selected node, else the first decision', () => {
  expect(navigationStart(index, 'c1')).toBe('c1');
  expect(navigationStart(index, END_NODE_ID)).toBe(END_NODE_ID);
  expect(navigationStart(index, null)).toBe('a');
  expect(navigationStart(index, 'gone')).toBe('a');
});

describe('focus indication', () => {
  const render = (component: typeof DecisionNode, id: string) =>
    renderToStaticMarkup(
      createElement(
        ReactFlowProvider,
        null,
        createElement(component, { id } as Parameters<typeof DecisionNode>[0]),
      ),
    );

  it('marks the decision whose option has keyboard focus as current', () => {
    useViewer.setState({ index, focused: 'a2' });
    expect(render(DecisionNode, 'a')).toContain('is-current');
    expect(render(DecisionNode, 'c')).not.toContain('is-current');
  });

  it('leaves a focused decision itself to the focus ring', () => {
    useViewer.setState({ index, focused: 'a' });
    expect(render(DecisionNode, 'a')).not.toContain('is-current');
    useViewer.setState({ focused: null });
    expect(render(DecisionNode, 'a')).not.toContain('is-current');
  });

  it("announces an option's place within its decision", () => {
    useViewer.setState({ index, focused: null });
    expect(render(OptionNode, 'a2')).toContain('Option 2 of 3 in Decision a.');
  });
});
