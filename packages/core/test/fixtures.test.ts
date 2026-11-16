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
  solveUniverse,
  universePath,
  universeBudgetChecks,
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

  it.each(files)('%s validates with only its intentional budget disclosures', (file) => {
    const result = parseGraphJson(readFileSync(join(examplesDir, file), 'utf8'));
    expect(result.ok ? [] : result.errors).toEqual([]);
    if (file === 's32k344-keyless-entry.forkmap.json') {
      expect(result.warnings).toHaveLength(4);
      expect(
        result.warnings.filter((w) => w.message.includes('compliance unverified')),
      ).toHaveLength(3);
      expect(result.warnings.filter((w) => w.message.startsWith('Pruned by budget:'))).toHaveLength(
        1,
      );
    } else expect(result.warnings).toEqual([]);
  });

  it.each(files)('%s marks exactly the computed dominated options as dominated', (file) => {
    const graph = load(file);
    const computed = computeDominance(graph).map((finding) => finding.option);
    const authored = graph.decisions
      .flatMap((d) => d.options)
      .filter((o) => o.status === 'dominated')
      .map((o) => o.id);
    expect(authored.sort()).toEqual(computed.sort());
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
    const { universe, consistent } = solveUniverse(index);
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

describe('S32K344 wireless keyless entry', () => {
  const graph = load('s32k344-keyless-entry.forkmap.json');
  const index = indexGraph(graph);

  it('models the major access decisions and real conditional branches', () => {
    expect(index.sequence).toEqual([
      'access',
      'lf-policy',
      'anchor-topology',
      'relay-defense',
      'key-logic',
      'security-engine',
      'radio-interface',
      'vehicle-network',
      'wake-strategy',
      'software-stack',
      'assurance',
      'event-storage',
    ]);
    expect(graph.domainPacks).toEqual(['embedded']);
    expect(graph.priorities.find((p) => p.axis === 'unlock-latency')?.category).toBe('performance');
  });

  it('recommends a coherent hybrid path with authenticated ranging and gated fob fallback', () => {
    const { universe, consistent } = solveUniverse(index);
    expect(consistent).toBe(true);
    expect(universe.choices).toMatchObject({
      access: 'access-hybrid',
      'lf-policy': 'lf-confirm',
      'relay-defense': 'defense-ranging',
      'radio-interface': 'interface-can',
      'security-engine': 'hse-local',
    });
    const fobOnly = solveUniverse(index, { picks: { access: 'access-lf' } });
    expect(fobOnly.consistent).toBe(true);
    expect(fobOnly.universe.choices['anchor-topology']).toBeUndefined();
    expect(fobOnly.universe.choices['relay-defense']).toBe('defense-confirm');
  });

  it('prunes known excessive RAM allocations and keeps current estimates unverified', () => {
    expect(index.options.get('buffer-large')?.status).toBe('pruned');
    expect(index.options.get('buffer-large')?.statusReason).toContain('640 KiB');
    expect(index.options.get('wake-event')?.status).not.toBe('pruned');
    const checks = universeBudgetChecks(index, solveUniverse(index).universe);
    expect(checks.find((c) => c.budget.id === 'parked-current-cap')?.status).toBe('unknown');
    expect(checks.find((c) => c.budget.id === 'event-buffer-cap')?.status).toBe('within');
    expect(
      rankUniverses(index).universes.every(
        (u) => u.universe.choices['event-storage'] !== 'buffer-large',
      ),
    ).toBe(true);
  });

  it('never bypasses the selected ranging policy through passive LF fallback', () => {
    const ranking = rankUniverses(index);
    expect(ranking.truncated).toBe(false);
    expect(ranking.approximate).toBe(false);
    expect(ranking.total).toBeGreaterThan(100);
    for (const { universe } of ranking.universes) {
      expect(Object.values(universe.choices)).not.toContain('defense-rssi');
      if (universe.choices['relay-defense'] === 'defense-ranging') {
        expect(universe.choices['lf-policy']).not.toBe('lf-passive');
        expect(universe.choices.access).not.toBe('access-lf');
      }
    }
  });
});
