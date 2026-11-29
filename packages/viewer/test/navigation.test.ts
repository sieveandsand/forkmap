import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { END_NODE_ID, FEATURE_NODE_ID, indexGraph, parseGraphJson } from '@forkmap/core';
import { ReactFlowProvider } from '@xyflow/react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { decision, graph } from '../../core/test/helpers';
import { DecisionNode, OptionNode, type CardData } from '../src/components/nodes/nodes';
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

// Flow order: a, then b (conditional on a1, so it sits in a's deck), then c.
function parseExample(name: string) {
  const file = join(import.meta.dirname, '..', '..', '..', 'examples', name);
  const result = parseGraphJson(readFileSync(file, 'utf8'));
  if (!result.ok) throw new Error('invalid example');
  return result.graph;
}

const index = indexGraph(
  graph([
    decision('a', ['a1', 'a2', 'a3']),
    decision('c', ['c1', 'c2']),
    decision('b', ['b1'], ['a1']),
  ]),
);
const tucked = () => false;
const move = (id: string, ...keys: NavigationKey[]) =>
  keys.reduce<string | undefined>((at, key) => (at ? navigationTarget(index, at, key) : at), id);

describe('horizontal movement', () => {
  it('steps across the cards in flow order, from the feature to the path summary', () => {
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

  it('visits an Only-if card fanned out behind its decision, from the card or its options', () => {
    expect(navigationTarget(index, 'a', 'ArrowRight')).toBe('b');
    expect(navigationTarget(index, 'a3', 'ArrowRight')).toBe('b');
    expect(navigationTarget(index, 'b1', 'ArrowRight')).toBe('c');
    expect(navigationTarget(index, 'b', 'ArrowLeft')).toBe('a');
    expect(navigationTarget(index, 'c2', 'ArrowLeft')).toBe('b');
    expect(navigationTarget(index, 'c2', 'ArrowRight')).toBe(END_NODE_ID);
    expect(navigationTarget(index, 'a1', 'ArrowLeft')).toBe(FEATURE_NODE_ID);
  });

  it('passes over Only-if cards still tucked behind, which are not drawn', () => {
    expect(navigationTarget(index, 'a2', 'ArrowRight', tucked)).toBe('c');
    expect(navigationTarget(index, 'c', 'ArrowLeft', tucked)).toBe('a');
    expect(navigationTarget(index, 'b', 'ArrowRight', tucked)).toBeUndefined();
  });

  it('stops at both ends instead of wrapping', () => {
    expect(navigationTarget(index, FEATURE_NODE_ID, 'ArrowLeft')).toBeUndefined();
    expect(navigationTarget(index, END_NODE_ID, 'ArrowRight')).toBeUndefined();
  });
});

describe('vertical movement', () => {
  it("walks the current card's options top to bottom and back", () => {
    expect(move('a', 'ArrowDown')).toBe('a1');
    expect(move('a', 'ArrowDown', 'ArrowDown', 'ArrowDown')).toBe('a3');
    expect(move('a3', 'ArrowUp', 'ArrowUp')).toBe('a1');
    expect(move('b', 'ArrowDown')).toBe('b1');
  });

  it('returns to the card header from the first option', () => {
    expect(navigationTarget(index, 'a1', 'ArrowUp')).toBe('a');
    expect(navigationTarget(index, 'b1', 'ArrowUp')).toBe('b');
  });

  it('stays inside the card at its edges', () => {
    expect(navigationTarget(index, 'a', 'ArrowUp')).toBeUndefined();
    expect(navigationTarget(index, 'a3', 'ArrowDown')).toBeUndefined();
    expect(navigationTarget(index, 'b', 'ArrowUp')).toBeUndefined();
    expect(navigationTarget(index, 'b1', 'ArrowDown')).toBeUndefined();
  });

  it('does nothing on the feature and path summary, which have no options', () => {
    for (const id of [FEATURE_NODE_ID, END_NODE_ID]) {
      expect(navigationTarget(index, id, 'ArrowUp')).toBeUndefined();
      expect(navigationTarget(index, id, 'ArrowDown')).toBeUndefined();
    }
  });
});

describe('the s32k344 Access deck', () => {
  const s32k = indexGraph(parseExample('s32k344-keyless-entry.forkmap.json'));
  const shownFor =
    (...cards: string[]) =>
    (id: string) =>
      cards.includes(id);
  const walk = (shown: (id: string) => boolean, from: string, ...keys: NavigationKey[]) =>
    keys.reduce<string | undefined>(
      (at, key) => (at ? navigationTarget(s32k, at, key, shown) : at),
      from,
    );

  it('reaches both fanned cards and their options when Hybrid fans them out', () => {
    const hybrid = shownFor('lf-policy', 'anchor-topology');
    expect(walk(hybrid, 'access-hybrid', 'ArrowRight')).toBe('lf-policy');
    expect(walk(hybrid, 'access-hybrid', 'ArrowRight', 'ArrowDown')).toBe('lf-confirm');
    expect(walk(hybrid, 'lf-confirm', 'ArrowRight')).toBe('anchor-topology');
    expect(walk(hybrid, 'anchor-topology', 'ArrowDown', 'ArrowDown')).toBe('anchors-central');
    expect(walk(hybrid, 'anchors-central', 'ArrowRight')).toBe('relay-defense');
    expect(walk(hybrid, 'relay-defense', 'ArrowLeft', 'ArrowLeft', 'ArrowLeft')).toBe('access');
  });

  it('reaches only the fanned card when Digital leaves the fob policy tucked', () => {
    const digital = shownFor('anchor-topology');
    expect(walk(digital, 'access', 'ArrowRight')).toBe('anchor-topology');
    expect(walk(digital, 'anchor-topology', 'ArrowRight')).toBe('relay-defense');
    expect(walk(digital, 'relay-defense', 'ArrowLeft', 'ArrowLeft')).toBe('access');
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
  expect(navigationStart(index, 'b1')).toBe('b1');
  // A selection tucked behind its deck cannot take focus.
  expect(navigationStart(index, 'b1', tucked)).toBe('a');
});

describe('focus indication', () => {
  const render = (component: typeof DecisionNode, id: string, data: CardData = {}) =>
    renderToStaticMarkup(
      createElement(
        ReactFlowProvider,
        null,
        createElement(component, { id, data } as Parameters<typeof DecisionNode>[0]),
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

  it('draws the rims of Only-if cards tucked behind, and fanned cards turned in perspective', () => {
    useViewer.setState({ index, focused: null });
    const front = render(DecisionNode, 'a', { deck: true, tucked: ['b'] });
    expect(front.match(/fm-deck-edge/g)).toHaveLength(1);
    expect(front).toContain('has-deck');
    expect(front).toContain('Behind this card: Decision b (only if Option a1)');
    expect(front).toContain('1 Only-if decision tucked behind.');
    const fanned = render(DecisionNode, 'b', {
      scale: 0.9,
      depth: 1,
      origin: { x: 0, y: 60 },
      from: { x: -300, y: 52 },
    });
    expect(fanned).toContain('class="fm-fan"');
    expect(fanned).toContain('perspective(1300px) rotateY(-9deg)');
    expect(fanned).toContain('transform-origin:0px 60px');
    expect(fanned).toContain('is-behind');
    expect(fanned).toContain('aria-label="Only if Option a1: Decision b.');
    expect(render(DecisionNode, 'a')).not.toContain('fm-deck');
    expect(render(DecisionNode, 'a')).not.toContain('fm-fan');
  });

  it('tags an option with the Only-if decisions it unlocks', () => {
    useViewer.setState({ index, graph: index.graph, focused: null });
    const render = (id: string) =>
      renderToStaticMarkup(
        createElement(
          ReactFlowProvider,
          null,
          createElement(OptionNode, { id, data: {} } as Parameters<typeof OptionNode>[0]),
        ),
      );
    expect(render('a1')).toContain('Unlocks Decision b');
    expect(render('a1')).toContain('Unlocks Decision b.');
    expect(render('a2')).not.toContain('Unlocks');
  });
});
