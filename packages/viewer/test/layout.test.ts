import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGraphJson, type Decision, type ForkGraph } from '@forkmap/core';
import ELK from 'elkjs/lib/elk.bundled.js';
import { describe, expect, it } from 'vitest';
import { analyzeGraph } from '../src/model/analysis';
import { GROUP_WIDTH, type LayoutNode } from '../src/model/layout';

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
    schema: 'forkmap.graph/v2',
    id: 'synthetic',
    title: 'Synthetic',
    feature: { request: 'Stress the layout.' },
    priorities: [
      { axis: 'a', category: 'performance', label: 'A', weight: 2 },
      { axis: 'b', category: 'correctness-safety', label: 'B', weight: 1 },
    ],
    decisions,
  };
}

function overlaps(a: LayoutNode, b: LayoutNode): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe.each(['caiman-growing-boards.forkmap.json', 's32k344-keyless-entry.forkmap.json'])(
  'layout of %s',
  (file) => {
    it('places every node, keeps options inside their decision, and never overlaps columns', async () => {
      const graph = load(file);
      const { layout } = await analyzeGraph(graph, elk);
      const optionCount = graph.decisions.reduce((n, d) => n + d.options.length, 0);
      expect(layout.nodes).toHaveLength(graph.decisions.length + optionCount + 2);
      const byId = new Map(layout.nodes.map((n) => [n.id, n]));
      for (const node of layout.nodes.filter((n) => n.kind === 'option')) {
        const group = byId.get(node.decisionId ?? '');
        expect(group?.width).toBe(GROUP_WIDTH);
        expect(node.x).toBeGreaterThanOrEqual(group!.x);
        expect(node.y + node.height).toBeLessThanOrEqual(group!.y + group!.height);
      }
      const columns = layout.nodes.filter((n) => n.kind !== 'option');
      for (let i = 0; i < columns.length; i++) {
        for (let j = i + 1; j < columns.length; j++) {
          expect(overlaps(columns[i]!, columns[j]!), `${columns[i]!.id} / ${columns[j]!.id}`).toBe(
            false,
          );
        }
      }
    });

    it('routes every edge from the source card to the target column', async () => {
      const { layout } = await analyzeGraph(load(file), elk);
      const byId = new Map(layout.nodes.map((n) => [n.id, n]));
      for (const edge of layout.edges) {
        expect(edge.points.length).toBeGreaterThanOrEqual(2);
        const source = byId.get(edge.source)!;
        const target = byId.get(edge.target)!;
        const [startX] = edge.d.slice(2).split(' ').map(Number);
        expect(startX).toBeCloseTo(source.x + source.width, 0);
        expect(edge.points[edge.points.length - 1]!.x).toBeCloseTo(target.x, 0);
        expect(edge.d).toMatch(/ C /);
      }
    });
  },
);

describe('a 200-node graph without constraints', () => {
  it('lays out and ranks the exact top universes within seconds, truncating the count', async () => {
    const graph = syntheticGraph(40);
    const nodes = graph.decisions.length + graph.decisions.length * 4;
    expect(nodes).toBe(200);
    const start = performance.now();
    const { layout, ranking } = await analyzeGraph(graph, elk);
    const elapsed = performance.now() - start;
    expect(layout.nodes).toHaveLength(nodes + 2);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    expect(ranking.top.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(10_000);
  });
});
