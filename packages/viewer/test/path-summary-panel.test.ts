import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { END_NODE_ID, indexGraph, parseGraphJson, solveUniverse } from '@forkmap/core';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { DetailPanel } from '../src/components/panels/DetailPanel';
import { useViewer, type ViewerState } from '../src/state/store';
import type * as ViewerStore from '../src/state/store';

// Read the current store snapshot during SSR, rather than Zustand's boot-time server snapshot.
// The component, summary model, solver, and example data remain real.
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

beforeEach(() => {
  useViewer.setState(useViewer.getInitialState(), true);
  const parsed = parseGraphJson(
    readFileSync(
      join(import.meta.dirname, '../../../examples/s32k344-keyless-entry.forkmap.json'),
      'utf8',
    ),
  );
  if (!parsed.ok) throw new Error('Invalid example');
  const index = indexGraph(parsed.graph);
  const current = solveUniverse(index);
  useViewer.setState({
    graph: index.graph,
    index,
    current,
    recommended: current.universe,
    selection: { kind: 'end', id: END_NODE_ID },
    panel: 'detail',
  });
});

it('expands the recommended digest with actionable details without repeating the graph path', () => {
  const html = renderToStaticMarkup(createElement(DetailPanel));
  expect(html).toContain('Recommended path');
  // These details are counted or omitted by the digest and must be available after opening it.
  expect(html).toContain(
    'Missed handle wake; stuck interrupt; repetitive adversarial discovery wakes.',
  );
  expect(html).toContain('Wake-strategy parked current');
  expect(html).toContain('estimate 250 uA; compliance unverified.');
  expect(html).toContain('Flash / RAM'); // third positive axis, beyond the digest's two gains
  expect(html).toContain('Real-time determinism'); // a cost beyond the digest's first two
  expect(html).not.toContain('The path, decision by decision');
  expect(html).not.toContain('Not on this path');
  expect(html).not.toContain('Offer BLE/UWB phone access with a separate LF/UHF fob path.');
  expect(html).not.toContain('Click options to explore another path');
});

it('refreshes the expanded details and baseline delta when the selected path changes', () => {
  useViewer.getState().pick('access-lf');
  const html = renderToStaticMarkup(createElement(DetailPanel));
  expect(html).toContain('Custom path · 3 changes');
  expect(html).toContain('No longer applies: Digital-key radio placement');
  expect(html).toContain(
    'A valid fob response does not establish proximity; review the selected confirmation policy against relayed responses.',
  );
  expect(html).toContain('Compare with recommended');
  expect(html).not.toContain('The path, decision by decision');
});
