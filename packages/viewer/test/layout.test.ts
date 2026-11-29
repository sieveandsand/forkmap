import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  indexGraph,
  parseGraphJson,
  solveUniverse,
  type Decision,
  type ForkGraph,
} from '@forkmap/core';
import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { analyzeGraph } from '../src/model/analysis';
import {
  arrangeLayout,
  DECK,
  decisionColumns,
  fanScale,
  GROUP,
  GROUP_WIDTH,
  project,
  revealedDecisions,
  smoothPath,
  type LayoutNode,
  type Point,
} from '../src/model/layout';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');
const elk = new ELK();

function load(name: string): ForkGraph {
  const result = parseGraphJson(readFileSync(join(examples, name), 'utf8'));
  if (!result.ok) throw new Error('invalid example');
  return result.graph;
}

/** A wide synthetic graph: `count` decisions of four options, every fifth one conditional. */
export function syntheticGraph(count: number): ForkGraph {
  const decisions: Decision[] = [];
  for (let d = 0; d < count; d++) {
    const parent = d % 5 === 4 ? decisions[d - 1] : undefined;
    const decision: Decision = {
      id: `d${d}`,
      title: `Decision ${d}`,
      question: `Question ${d}?`,
      whyItMatters: 'Synthetic.',
      impact: 'medium',
      reversibility: 'moderate',
      options: [0, 1, 2, 3].map((o) => ({
        id: `d${d}-o${o}`,
        title: `Option ${d}.${o}`,
        summary: 'Synthetic option used for layout and performance checks.',
        fidelity: 'L0' as const,
        status: 'candidate' as const,
        tradeoffs: [
          {
            axis: 'a',
            score: ((d + o) % 5) - 2,
            claim: 'c',
            evidence: [{ kind: 'reasoning' as const, ref: 'r' }],
          },
          {
            axis: 'b',
            score: ((d * 3 + o * 2) % 5) - 2,
            claim: 'c',
            evidence: [{ kind: 'reasoning' as const, ref: 'r' }],
          },
        ],
      })),
    };
    if (parent) decision.appliesWhen = [`${parent.id}-o0`];
    decisions.push(decision);
  }
  return {
    schema: 'forkmap.graph/v3',
    id: 'synthetic',
    title: 'Synthetic',
    feature: { request: 'Stress the layout.' },
    priorities: [
      { axis: 'a', category: 'performance', label: 'A', weight: 2 },
      { axis: 'b', category: 'correctness', label: 'B', weight: 1 },
    ],
    decisions,
  };
}

function overlaps(a: LayoutNode, b: LayoutNode): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

function routeSegments(d: string): Point[][] {
  const segments: Point[][] = [];
  let start = { x: 0, y: 0 };
  for (const [, command, coordinates] of d.matchAll(/([MLQC])([^MLQC]*)/g)) {
    const values = coordinates!
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const points = [start];
    for (let i = 0; i < values.length; i += 2) {
      points.push({ x: values[i]!, y: values[i + 1]! });
    }
    if (command !== 'M' && points.some((p) => p.x !== start.x || p.y !== start.y)) {
      segments.push(points);
    }
    start = points.at(-1)!;
  }
  return segments;
}

function expectSmoothTurns(segments: Point[][]) {
  const first = segments[0]!;
  const last = segments.at(-1)!;
  expect(first[1]!.y).toBeCloseTo(first[0]!.y);
  expect(last.at(-2)!.y).toBeCloseTo(last.at(-1)!.y);
  for (let i = 1; i < segments.length; i++) {
    const incoming = segments[i - 1]!;
    const outgoing = segments[i]!;
    const join = outgoing[0]!;
    const before = incoming.at(-2)!;
    const after = outgoing[1]!;
    const dx = join.x - before.x;
    const dy = join.y - before.y;
    const nextX = after.x - join.x;
    const nextY = after.y - join.y;
    expect(dx * nextY - dy * nextX).toBeCloseTo(0);
    expect(dx * nextX + dy * nextY).toBeGreaterThan(0);
  }
}

async function arranged(graph: ForkGraph, ...picks: Record<string, string>[]) {
  const index = indexGraph(graph);
  const { layout: base } = await analyzeGraph(graph, elk);
  const paths = picks.map((pick) => solveUniverse(index, { picks: pick }).universe.choices);
  const layout = arrangeLayout(index, base, revealedDecisions(index, ...paths), paths);
  return { index, layout, byId: new Map(layout.nodes.map((n) => [n.id, n])) };
}

describe.each<[string, Record<string, string>]>([
  ['caiman-growing-boards.forkmap.json', {}],
  ['s32k344-keyless-entry.forkmap.json', { access: 'access-hybrid' }],
])('layout of %s', (file, picks) => {
  it('places every card when every deck is fanned out, without overlaps', async () => {
    const graph = load(file);
    const { layout, byId } = await arranged(graph, picks);
    const optionCount = graph.decisions.reduce((n, d) => n + d.options.length, 0);
    expect(layout.nodes).toHaveLength(graph.decisions.length + optionCount + 2);
    for (const node of layout.nodes.filter((n) => n.kind === 'option')) {
      const group = byId.get(node.decisionId ?? '')!;
      expect(group.width).toBeCloseTo(GROUP_WIDTH * (group.scale ?? 1));
      expect(node.scale).toBe(group.scale);
      expect(node.x).toBeGreaterThanOrEqual(group.x);
      expect(node.x + node.width).toBeLessThanOrEqual(group.x + group.width);
      expect(node.y + node.height).toBeLessThanOrEqual(group.y + group.height);
    }
    const cards = layout.nodes.filter((n) => n.kind !== 'option');
    for (let i = 0; i < cards.length; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        expect(overlaps(cards[i]!, cards[j]!), `${cards[i]!.id} / ${cards[j]!.id}`).toBe(false);
      }
    }
    expect(layout.nodes.every((n) => n.x + n.width <= layout.width)).toBe(true);
    expect(layout.nodes.every((n) => n.y + n.height <= layout.height)).toBe(true);
  });

  it('routes every edge from the source card to the target card', async () => {
    for (const path of picks.access ? [picks, { access: 'access-lf' }] : [picks]) {
      const { layout, byId } = await arranged(load(file), path);
      for (const edge of layout.edges) {
        expect(edge.points.length).toBeGreaterThanOrEqual(2);
        const source = byId.get(edge.source)!;
        const segments = routeSegments(edge.d);
        const exit = project(source.tilt, {
          x: source.x + source.width,
          y: source.y + source.height / 2,
        });
        expect(segments[0]![0]!.x).toBeCloseTo(exit.x, 0);
        if (source.kind === 'option') expect(segments[0]![0]!.y).toBeCloseTo(exit.y, 0);
        const end = edge.points[edge.points.length - 1]!;
        if (edge.tucked) {
          const holder = byId.get(edge.tucked)!;
          expect(edge.unlocks).toBe(true);
          expect(holder.tucked).toContain(edge.target);
          // Into a rim showing beyond the front card's right edge.
          expect(end.x).toBeGreaterThan(holder.x + holder.width);
          expect(end.x).toBeLessThanOrEqual(holder.x + holder.width + DECK.peek * DECK.maxPeek);
        } else {
          const target = byId.get(edge.target)!;
          expect(end.x).toBeCloseTo(target.x, 0);
        }
        expect(segments.at(-1)!.at(-1)).toEqual(end);
      }
    }
  });
});

describe('Only-if decks', () => {
  const s32k = () => load('s32k344-keyless-entry.forkmap.json');

  it('keeps each column to one top-level decision, with its Only-if decisions behind it', () => {
    const index = indexGraph(s32k());
    expect(decisionColumns(index)[0]).toEqual(['access', 'lf-policy', 'anchor-topology']);
    expect(decisionColumns(index).every((column) => !index.parentOf.has(column[0]!))).toBe(true);
  });

  it('routes each unlock into a hidden decision to the same tucked rim', async () => {
    const { layout, byId } = await arranged(s32k(), { access: 'access-lf' });
    expect(byId.has('anchor-topology')).toBe(false);
    expect(byId.has('anchors-central')).toBe(false);
    expect(byId.get('access')!.tucked).toEqual(['anchor-topology']);
    expect(byId.get('access')!.deck).toBe(true);
    const tucked = layout.edges.filter((edge) => edge.tucked === 'access');
    expect(tucked.map((edge) => edge.id).sort()).toEqual([
      'access-digital->anchor-topology',
      'access-hybrid->anchor-topology',
    ]);
    for (const edge of tucked) expectSmoothTurns(routeSegments(edge.d));
    expect(tucked[0]!.points.at(-1)).toEqual(tucked[1]!.points.at(-1));
  });

  it('pushes a picked Only-if card back and fans it out to the back right', async () => {
    const { layout, byId } = await arranged(s32k(), { access: 'access-digital' });
    const access = byId.get('access')!;
    const anchor = byId.get('anchor-topology')!;
    expect(access.scale).toBeUndefined();
    expect(anchor.scale).toBe(fanScale(1));
    expect(anchor.scale).toBeLessThan(1);
    expect(anchor.depth).toBe(1);
    expect(anchor.x).toBeGreaterThan(access.x + access.width);
    expect(anchor.y).toBeLessThan(access.y);
    // Its options are on the same turned plane, at the same depth.
    const central = byId.get('anchors-central')!;
    expect(central.scale).toBe(anchor.scale);
    expect(central.tilt).toEqual(anchor.tilt);
    expect(access.tucked).toEqual(['lf-policy']);
    // The picked option's dashed edge runs into the fanned card's port.
    const unlock = layout.edges.find((edge) => edge.id === 'access-digital->anchor-topology')!;
    expect(unlock.unlocks).toBe(true);
    expect(unlock.tucked).toBeUndefined();
    expect(unlock.points.at(-1)).toEqual({
      x: anchor.x,
      y: anchor.y + GROUP.portY * anchor.scale!,
    });
    // The next column moves right to make room, and edges from the fanned card reach it.
    const relay = byId.get('relay-defense')!;
    expect(relay.x).toBeGreaterThan(anchor.x + anchor.width);
    const next = layout.edges.find((edge) => edge.id === 'anchors-central->relay-defense')!;
    expect(next.points.at(-1)!.x).toBeCloseTo(relay.x);
    // Edges out of a tucked card are not drawn.
    expect(layout.edges.some((edge) => edge.source === 'lf-confirm')).toBe(false);
  });

  it('fans several picked cards further back, each smaller and higher, with edges clear of them', async () => {
    const { layout, byId } = await arranged(s32k(), { access: 'access-hybrid' });
    const lf = byId.get('lf-policy')!;
    const anchor = byId.get('anchor-topology')!;
    expect(byId.get('access')!.tucked).toBeUndefined();
    expect(anchor.depth).toBe(2);
    expect(anchor.scale).toBeLessThan(lf.scale!);
    expect(anchor.x).toBeGreaterThan(lf.x + lf.width);
    expect(anchor.y).toBeLessThan(lf.y);
    const edge = (id: string) => layout.edges.find((e) => e.id === id)!;
    expectSmoothTurns(routeSegments(edge('access-hybrid->lf-policy').d));
    // Edges into the card further back share one lane and arrive above the card in front of it.
    expect(edge('lf-confirm->anchor-topology').points[1]!.x).toBe(
      edge('lf-passive->anchor-topology').points[1]!.x,
    );
    expect(edge('lf-confirm->anchor-topology').points.at(-1)!.y).toBeLessThan(lf.y);
    const compared = await arranged(s32k(), { access: 'access-hybrid' }, { access: 'access-lf' });
    const exit = compared.layout.edges.find((edge) => edge.id === 'lf-confirm->relay-defense')!;
    expectSmoothTurns(routeSegments(exit.d));
    const below = exit.points[2]!.y;
    const fartherCard = compared.byId.get('anchor-topology')!;
    expect(below).toBeGreaterThan(fartherCard.y + fartherCard.height);
  });

  it('keeps titles legible and cards separated through a sixteen-decision fan', async () => {
    const graph = syntheticGraph(16);
    graph.decisions.slice(1).forEach((decision, i) => {
      decision.appliesWhen = [`d${i}-o0`];
    });
    const picks = Object.fromEntries(graph.decisions.map((d) => [d.id, d.options[0]!.id]));
    const { byId } = await arranged(graph, picks);
    let previous = byId.get('d0')!;
    for (const decision of graph.decisions.slice(1)) {
      const card = byId.get(decision.id)!;
      const option = byId.get(decision.options[0]!.id)!;
      expect(13 * card.scale!).toBeGreaterThanOrEqual(10);
      expect(option.scale).toBe(card.scale);
      expect(card.x).toBeGreaterThan(previous.x + previous.width);
      expect(card.y).toBeLessThan(previous.y);
      previous = card;
    }
  });

  it('draws edges out of a fanned card only where the current picks let them lead', async () => {
    const graph = s32k();
    const index = indexGraph(graph);
    const { layout: base } = await analyzeGraph(graph, elk);
    const path = (access: string) => solveUniverse(index, { picks: { access } }).universe.choices;
    const drawn = (...paths: Record<string, string>[]) =>
      new Set(
        arrangeLayout(index, base, revealedDecisions(index, ...paths), paths).edges.map(
          (edge) => edge.id,
        ),
      );
    // Hybrid unlocks both cards, so the fob policy always leads on to the radio placement.
    const hybrid = drawn(path('access-hybrid'));
    expect(hybrid.has('lf-confirm->anchor-topology')).toBe(true);
    expect(hybrid.has('lf-passive->anchor-topology')).toBe(true);
    expect(hybrid.has('lf-confirm->relay-defense')).toBe(false);
    expect(hybrid.has('lf-passive->relay-defense')).toBe(false);
    // With LF alone the fob policy is the last card, so it leads to the next column.
    expect(drawn(path('access-lf')).has('lf-confirm->relay-defense')).toBe(true);
    // While comparing, an edge either path allows is drawn.
    const both = drawn(path('access-hybrid'), path('access-lf'));
    expect(both.has('lf-confirm->relay-defense')).toBe(true);
    expect(both.has('lf-confirm->anchor-topology')).toBe(true);
  });

  it('draws deck routes as smooth curves: a long first sweep, tight later turns', () => {
    // Out of a card 20px into its lane, up the lane, then across to a port 280px to the right.
    const d = smoothPath(
      [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: -200 },
        { x: 300, y: -200 },
      ],
      26,
      140,
    );
    const segments = routeSegments(d);
    const first = segments[0]!;
    const last = segments.at(-1)!;
    expect(first[0]).toEqual({ x: 0, y: 0 });
    expect(last.at(-1)).toEqual({ x: 300, y: -200 });
    expect(first[1]!.x).toBeGreaterThan(0);
    expect(last.at(-2)!.x).toBeLessThan(300);

    expectSmoothTurns(segments);
    const joins = segments.map((segment) => segment.at(-1));
    expect(joins).toContainEqual({ x: 20, y: -140 });
    expect(joins).toContainEqual({ x: 20, y: -174 });
    expect(joins).toContainEqual({ x: 46, y: -200 });
  });

  it('projects a fanned card in perspective about its left edge', () => {
    const tilt = { origin: { x: 100, y: 50 } };
    expect(project(undefined, { x: 7, y: 9 })).toEqual({ x: 7, y: 9 });
    expect(project(tilt, { x: 100, y: 10 })).toEqual({ x: 100, y: 10 });
    // 200px along a card turned 9 degrees, seen from 1300px: cos 9° · 1300 / (1300 − 200 sin 9°).
    const far = project(tilt, { x: 300, y: 150 });
    expect(far.x).toBeCloseTo(302.41, 1);
    expect(far.y).toBeCloseTo(152.47, 1);
  });

  it('reveals the Only-if decisions that apply on any given path', () => {
    const index = indexGraph(s32k());
    expect([...revealedDecisions(index, { access: 'access-lf' })]).toEqual(['lf-policy']);
    expect(
      [...revealedDecisions(index, { access: 'access-lf' }, { access: 'access-digital' })].sort(),
    ).toEqual(['anchor-topology', 'lf-policy']);
    expect(revealedDecisions(index).size).toBe(0);
  });
});

describe('a 200-node graph without constraints', () => {
  it('lays out and ranks the exact top universes within seconds, truncating the count', async () => {
    const graph = syntheticGraph(40);
    const nodes = graph.decisions.length + graph.decisions.length * 4;
    expect(nodes).toBe(200);
    const start = performance.now();
    const { layout, ranking } = await analyzeGraph(graph, elk);
    const index = indexGraph(graph);
    const picks = Object.fromEntries(graph.decisions.map((d) => [d.id, d.options[0]!.id]));
    const { choices } = solveUniverse(index, { picks }).universe;
    const all = arrangeLayout(index, layout, revealedDecisions(index, choices), [choices]);
    const elapsed = performance.now() - start;
    expect(all.nodes).toHaveLength(nodes + 2);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    expect(ranking.top.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(10_000);
  });
});
