import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeDominance,
  enumerateUniverses,
  flowEdges,
  indexGraph,
  parseGraphJson,
  rankUniverses,
  recommendedUniverse,
  universePath,
  type ForkGraph,
} from '../src/index.js';

const examplesDir = join(import.meta.dirname, '..', '..', '..', 'examples');

function load(name: string): ForkGraph {
  const result = parseGraphJson(readFileSync(join(examplesDir, name), 'utf8'));
  if (!result.ok) throw new Error(result.errors.map((e) => `${e.path}: ${e.message}`).join('\n'));
  return result.graph;
}

describe('example graphs', () => {
  const files = readdirSync(examplesDir).filter((file) => file.endsWith('.forkmap.json'));

  it.each(files)('%s validates without errors or warnings', (file) => {
    const result = parseGraphJson(readFileSync(join(examplesDir, file), 'utf8'));
    expect(result.ok ? [] : result.errors).toEqual([]);
    expect(result.warnings).toEqual([]);
  });

  it.each(files)('%s marks exactly the computed dominated options as dominated', (file) => {
    const graph = load(file);
    const computed = new Set(computeDominance(graph).map((finding) => finding.option));
    const authored = graph.decisions
      .flatMap((d) => d.options)
      .filter((o) => o.status === 'dominated');
    expect(authored.map((o) => o.id).sort()).toEqual(
      [...computed].filter((id) => authored.some((o) => o.id === id)).sort(),
    );
    for (const option of authored) expect(computed.has(option.id)).toBe(true);
  });

  it.each(files)('%s: every universe path uses edges of the flow graph', (file) => {
    const index = indexGraph(load(file));
    const edges = new Set(flowEdges(index).map((edge) => edge.id));
    const { universes, truncated } = enumerateUniverses(index);
    expect(truncated).toBe(false);
    expect(universes.length).toBeGreaterThan(0);
    for (const universe of universes) {
      for (const edge of universePath(index, universe).edges) expect(edges.has(edge)).toBe(true);
    }
  });
});

describe('Caiman growing boards', () => {
  const index = indexGraph(load('caiman-growing-boards.forkmap.json'));

  it('has the four settled decisions', () => {
    expect(index.sequence).toEqual(['d1-pins', 'd2-empty', 'd3-coverage', 'd4-revisions']);
  });

  it('highlights the chosen path by default', () => {
    const { universe, consistent } = recommendedUniverse(index);
    expect(consistent).toBe(true);
    expect(universe.choices).toEqual({
      'd1-pins': 'd1-track-head',
      'd2-empty': 'd2-zero-with-coverage',
      'd3-coverage': 'd3-free-text',
      'd4-revisions': 'd4-system-numbered',
    });
  });

  it('never lets an empty board go without a board-level coverage list', () => {
    const { universes } = enumerateUniverses(index);
    for (const universe of universes) {
      if (universe.choices['d2-empty'] === 'd2-zero-with-coverage') {
        expect(['d3-free-text', 'd3-taxonomy']).toContain(universe.choices['d3-coverage']);
      }
    }
  });
});

describe('Real-time sync', () => {
  const graph = load('realtime-sync.forkmap.json');
  const index = indexGraph(graph);

  it('is a 40–80 node graph with conditional decisions and constraints', () => {
    const nodes =
      graph.decisions.length + graph.decisions.reduce((n, d) => n + d.options.length, 0);
    expect(nodes).toBeGreaterThanOrEqual(40);
    expect(nodes).toBeLessThanOrEqual(80);
    expect(graph.decisions.filter((d) => d.appliesWhen).length).toBeGreaterThanOrEqual(3);
    expect(graph.constraints?.length).toBeGreaterThanOrEqual(5);
  });

  it('recommends a consistent universe', () => {
    const { universe, consistent } = recommendedUniverse(index);
    expect(consistent).toBe(true);
    expect(universe.choices['d-conflict']).toBe('o-server-ops');
    expect(universe.choices['d-transport']).toBe('o-ws');
    expect(universe.choices['d-ws-server']).toBe('o-ws-gateway');
    expect(universe.choices['d-vendor']).toBeUndefined();
  });

  it('ranks a handful of contenders out of thousands of universes', () => {
    const ranking = rankUniverses(index);
    expect(ranking.truncated).toBe(false);
    expect(ranking.universes.length).toBeGreaterThan(1000);
    expect(ranking.contenders).toBeLessThan(ranking.universes.length / 10);
  });
});
