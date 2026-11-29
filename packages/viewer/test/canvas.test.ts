import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  indexGraph,
  parseGraphJson,
  solveUniverse,
  type ForkGraph,
  type Universe,
} from '@forkmap/core';
import ELK from 'elkjs/lib/elk.bundled.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { decision, graph as fixture } from '../../core/test/helpers';
import { constraintLinks, paintedRoutes } from '../src/components/Canvas';
import { analyzeGraph } from '../src/model/analysis';
import {
  arrangeLayout,
  DECK,
  revealedDecisions,
  type BaseLayout,
  type LayoutResult,
} from '../src/model/layout';
import { arrangedLayout, useViewer, type ViewerState } from '../src/state/store';

function load(): ForkGraph {
  const file = join(
    import.meta.dirname,
    '..',
    '..',
    '..',
    'examples',
    's32k344-keyless-entry.forkmap.json',
  );
  const result = parseGraphJson(readFileSync(file, 'utf8'));
  if (!result.ok) throw new Error('invalid example');
  return result.graph;
}

const graph = load();
const index = indexGraph(graph);
let base: BaseLayout;
beforeAll(async () => {
  base = (await analyzeGraph(graph, new ELK())).layout;
});

const universe = (access: string) => solveUniverse(index, { picks: { access } }).universe;
const layoutFor = (...universes: Universe[]) => {
  const choices = universes.map((u) => u.choices);
  return arrangeLayout(index, base, revealedDecisions(index, ...choices), choices);
};
const routes = (layout: LayoutResult) =>
  layout.edges.map((edge) => ({
    id: edge.id,
    source: edge.source,
    data: { unlocks: edge.unlocks },
  }));
const unlockLines = (painted: ReturnType<typeof routes>) =>
  painted
    .filter((route) => route.data.unlocks)
    .map((route) => route.id)
    .sort();
/** Where the tucked unlock lines into a decision end: the rim its card shows. */
const rimOf = (layout: LayoutResult, decisionId: string) =>
  layout.edges.find((edge) => edge.tucked && edge.target === decisionId)!.points.at(-1)!;

describe('Only-if unlock lines', () => {
  const paint = (hovered: string | null = null) => {
    const state = useViewer.getState();
    const layout = arrangedLayout(state)!;
    return unlockLines(paintedRoutes(routes(layout), state.path.edges, state.bPath.edges, hovered));
  };

  it('draws every child of each picked or hovered option on either shown path', () => {
    useViewer.setState({ index, layout: base });
    useViewer.getState().setUniverse(universe('access-digital'));
    useViewer.getState().closePanel();
    expect(paint()).toEqual(['access-digital->anchor-topology']);
    expect(paint('access-hybrid')).toEqual([
      'access-digital->anchor-topology',
      'access-hybrid->anchor-topology',
      'access-hybrid->lf-policy',
    ]);
    useViewer.getState().openCompare(universe('access-hybrid'));
    expect(paint()).toEqual([
      'access-digital->anchor-topology',
      'access-hybrid->anchor-topology',
      'access-hybrid->lf-policy',
    ]);
    useViewer.getState().swapCompare();
    useViewer.getState().closePanel();
    expect(paint()).toEqual(['access-hybrid->anchor-topology', 'access-hybrid->lf-policy']);
  });

  it('shows unlocks past an incomplete decision and from a fanned option into a tucked rim', async () => {
    const nested = fixture([
      decision('gap', [{ id: 'unavailable', status: 'pruned' }]),
      decision('front', ['open']),
      decision('child', ['skip', 'reveal'], ['open']),
      decision('nested', [{ id: 'n1', status: 'pruned' }], ['reveal']),
    ]);
    const index = indexGraph(nested);
    const { layout } = await analyzeGraph(nested, new ELK());
    useViewer.setState({ index, layout });
    useViewer.getState().setUniverse({ choices: { front: 'open', child: 'skip' } });
    useViewer.getState().closePanel();
    const path = useViewer.getState().path;
    expect(path.nodes.has('front')).toBe(true);
    expect(path.nodes.has('open')).toBe(true);
    expect(path.nodes.has('skip')).toBe(true);
    expect(path.nodes.has('reveal')).toBe(false);
    expect(path.edges.has('skip->__end')).toBe(false);
    expect(path.nodes.has('nested')).toBe(false);
    useViewer.getState().openCompare({ choices: { front: 'open', child: 'reveal' } });
    const { bPath } = useViewer.getState();
    expect(bPath.nodes.has('reveal')).toBe(true);
    expect(bPath.nodes.has('skip')).toBe(false);
    expect(bPath.nodes.has('nested')).toBe(true);
    expect(bPath.edges.has('reveal->nested')).toBe(true);
    expect(bPath.edges.has('front->open')).toBe(false);
    useViewer.getState().closePanel();
    expect(paint()).toEqual(['open->child']);
    expect(paint('reveal')).toEqual(['open->child', 'reveal->nested']);
    const edge = arrangedLayout(useViewer.getState())!.edges.find((e) => e.id === 'reveal->nested');
    expect(edge?.tucked).toBe('front');
    const front = arrangedLayout(useViewer.getState())!.nodes.find((node) => node.id === 'front')!;
    expect(edge?.points.at(-1)!.x).toBeGreaterThan(front.x + front.width);
    useViewer.getState().pick('reveal');
    const picked = useViewer.getState().path;
    expect(picked.nodes.has('nested')).toBe(true);
    expect(picked.nodes.has('n1')).toBe(false);
    expect(picked.edges.has('reveal->nested')).toBe(true);
    expect(picked.edges.has('front->open')).toBe(false);
  });
});

describe('constraint links', () => {
  it.each([
    { targetOriginX: 400, sx: 209.409, sy: 48.767, tx: 412.801, ty: 200.241 },
    { targetOriginX: -400, sx: 12.801, sy: 49.879, tx: -190.591, ty: 202.466 },
    { targetOriginX: 0, sx: 209.409, sy: 48.767, tx: 209.409, ty: 202.466 },
  ])(
    'attaches both constraint ports after a −9° turn at 1300px perspective with target x=$targetOriginX',
    ({ targetOriginX, sx, sy, tx, ty }) => {
      const links = constraintLinks(
        [
          {
            id: 'anchors-distributed',
            kind: 'option',
            x: 20,
            y: 30,
            width: 180,
            height: 40,
            tilt: { origin: { x: 0, y: 100 } },
          },
          {
            id: 'interface-can',
            kind: 'option',
            x: targetOriginX + 20,
            y: 180,
            width: 180,
            height: 40,
            tilt: { origin: { x: targetOriginX, y: 100 } },
          },
        ],
        index,
        new Set(['anchors-distributed']),
      );
      const port = links.find((edge) => edge.target === 'interface-can')!.data!;
      expect(port.sx).toBeCloseTo(sx, 2);
      expect(port.sy).toBeCloseTo(sy, 2);
      expect(port.tx).toBeCloseTo(tx, 2);
      expect(port.ty).toBeCloseTo(ty, 2);
    },
  );

  it('end at the rim of a tucked card instead of being dropped', () => {
    // With Digital picked the fob policy is tucked behind Access; Ranging defense excludes its
    // passive fallback.
    const layout = layoutFor(universe('access-digital'));
    const links = constraintLinks(layout.nodes, index, new Set(['defense-ranging']));
    const link = links.find(
      (link) => link.source === 'defense-ranging' && link.target === 'access',
    )!;
    expect(link.ariaLabel).toBe('Edge from defense-ranging to lf-passive');
    const excludes = link.data!;
    const rim = rimOf(layout, 'lf-policy');
    const access = layout.nodes.find((node) => node.id === 'access')!;
    const ranging = layout.nodes.find((node) => node.id === 'defense-ranging')!;
    expect(excludes.kind).toBe('excludes');
    expect(excludes.ty).toBe(rim.y);
    // It meets the rim from the right, clear of the front card and the rims beside it.
    expect(excludes.tx).toBeGreaterThan(access.x + access.width + DECK.peek);
    expect(excludes.tx).toBeGreaterThanOrEqual(rim.x);
    expect(excludes.sx).toBeLessThan(ranging.x);
  });

  it('show every alternative a requirement accepts, tucked or not', () => {
    // With LF picked the radio placement card is tucked; SPI accepts a central radio or LF.
    const layout = layoutFor(universe('access-lf'));
    const links = constraintLinks(layout.nodes, index, new Set(['interface-spi']));
    expect(links.map((link) => link.target).sort()).toEqual(['access', 'access-lf']);
    const central = links.find((link) => link.target === 'access')!;
    expect(central.ariaLabel).toBe('Edge from interface-spi to anchors-central');
    expect(central.data!.ty).toBe(rimOf(layout, 'anchor-topology').y);
    const lf = links.find((link) => link.target === 'access-lf')!;
    expect(lf.source).toBe('interface-spi');
    expect(lf.ariaLabel).toBeUndefined();
  });

  it('are all drawn under Show all constraints, whatever is tucked', () => {
    const total = (graph.constraints ?? []).reduce((n, c) => n + c.to.length, 0);
    expect(total).toBe(8);
    for (const access of [null, 'access-lf', 'access-digital', 'access-hybrid']) {
      const layout = access === null ? layoutFor() : layoutFor(universe(access));
      const links = constraintLinks(layout.nodes, index, 'all');
      const visible = new Set(layout.nodes.map((node) => node.id));
      expect(links, String(access)).toHaveLength(total);
      for (const link of links) {
        expect(visible.has(link.source), link.id).toBe(true);
        expect(visible.has(link.target), link.id).toBe(true);
      }
      if (access === 'access-lf') {
        const distributed = links.find((link) => link.target === 'interface-can')!;
        expect(distributed.source).toBe('access');
        expect(distributed.ariaLabel).toBe('Edge from anchors-distributed to interface-can');
        expect(distributed.data!.sy).toBe(rimOf(layout, 'anchor-topology').y);
      }
    }
  });
});

describe('arranged layout', () => {
  const state = (picks: Record<string, string>) =>
    ({
      layout: base,
      index,
      current: solveUniverse(index, { picks }),
      compareB: null,
    }) as unknown as ViewerState;

  it('reuses a deck-free layout while picks and comparisons change the highlighted routes', async () => {
    const flat = fixture([decision('first', ['left', 'right']), decision('second', ['last'])]);
    const { layout } = await analyzeGraph(flat, new ELK());
    useViewer.setState({ index: indexGraph(flat), layout });
    const viewer = useViewer.getState();
    viewer.closePanel();
    viewer.setUniverse({ choices: { first: 'left', second: 'last' } });
    const original = arrangedLayout(useViewer.getState())!;
    expect(original.edges.some((edge) => edge.id === 'right->second')).toBe(true);
    expect(useViewer.getState().path.edges.has('left->second')).toBe(true);

    viewer.pick('right');
    expect(arrangedLayout(useViewer.getState())).toBe(original);
    expect(useViewer.getState().path.edges.has('right->second')).toBe(true);
    expect(useViewer.getState().path.edges.has('left->second')).toBe(false);
    viewer.openCompare({ choices: { first: 'left', second: 'last' } });
    expect(arrangedLayout(useViewer.getState())).toBe(original);
    expect(useViewer.getState().bPath.edges.has('left->second')).toBe(true);
    viewer.closePanel();
    expect(arrangedLayout(useViewer.getState())).toBe(original);
  });

  it('keeps the same cards across picks that leave the revealed cards unchanged', () => {
    const local = arrangedLayout(state({ access: 'access-lf', 'key-logic': 'logic-local' }))!;
    const central = arrangedLayout(state({ access: 'access-lf', 'key-logic': 'logic-central' }))!;
    expect(central.nodes).toBe(local.nodes);
    // A pick that reveals a different card places the cards afresh.
    const digital = arrangedLayout(state({ access: 'access-digital' }))!;
    expect(digital.nodes).not.toBe(local.nodes);
    expect(digital.nodes.some((node) => node.id === 'anchor-topology')).toBe(true);
    expect(digital.nodes.some((node) => node.id === 'lf-policy')).toBe(false);
  });
});
