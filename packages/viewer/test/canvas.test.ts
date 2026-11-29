import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  indexGraph,
  parseGraphJson,
  solveUniverse,
  universePath,
  type ForkGraph,
  type Universe,
} from '@forkmap/core';
import ELK from 'elkjs/lib/elk.bundled.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { constraintLinks, paintedRoutes } from '../src/components/Canvas';
import { analyzeGraph } from '../src/model/analysis';
import {
  arrangeLayout,
  DECK,
  revealedDecisions,
  type BaseLayout,
  type LayoutResult,
} from '../src/model/layout';
import { arrangedLayout, type ViewerState } from '../src/state/store';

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
const pathOf = (u: Universe) => new Set(universePath(index, u).edges);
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
  it('are drawn only from the picked option, or the hovered one', () => {
    const digital = universe('access-digital');
    const layout = layoutFor(digital);
    // Every Access option unlocks a card, but with Digital picked only its own line is drawn.
    expect(layout.edges.filter((edge) => edge.unlocks).length).toBeGreaterThan(1);
    expect(unlockLines(paintedRoutes(routes(layout), pathOf(digital), null, null))).toEqual([
      'access-digital->anchor-topology',
    ]);
    // Hovering LF shows its line into the tucked fob policy, and still not Hybrid's.
    expect(unlockLines(paintedRoutes(routes(layout), pathOf(digital), null, 'access-lf'))).toEqual([
      'access-digital->anchor-topology',
      'access-lf->lf-policy',
    ]);
    // While comparing against LF, LF is picked on universe B, so its line is drawn too.
    const lf = universe('access-lf');
    const compared = layoutFor(digital, lf);
    expect(unlockLines(paintedRoutes(routes(compared), pathOf(digital), pathOf(lf), null))).toEqual(
      ['access-digital->anchor-topology', 'access-lf->lf-policy'],
    );
  });
});

describe('constraint links', () => {
  it('end at the rim of a tucked card instead of being dropped', () => {
    // With Digital picked the fob policy is tucked behind Access; Ranging defense excludes its
    // passive fallback.
    const layout = layoutFor(universe('access-digital'));
    const links = constraintLinks(layout.nodes, index, new Set(['defense-ranging']));
    const excludes = links.find((link) => link.target === 'lf-passive')!.data!;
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
    expect(links.map((link) => link.target).sort()).toEqual(['access-lf', 'anchors-central']);
    const central = links.find((link) => link.target === 'anchors-central')!.data!;
    expect(central.ty).toBe(rimOf(layout, 'anchor-topology').y);
  });

  it('are all drawn under Show all constraints, whatever is tucked', () => {
    const total = (graph.constraints ?? []).reduce((n, c) => n + c.to.length, 0);
    expect(total).toBe(8);
    for (const access of [null, 'access-lf', 'access-digital', 'access-hybrid']) {
      const layout = access === null ? layoutFor() : layoutFor(universe(access));
      expect(constraintLinks(layout.nodes, index, 'all'), String(access)).toHaveLength(total);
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
