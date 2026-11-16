import { describe, expect, it } from 'vitest';
import {
  axisCatalog,
  CORE_CATEGORY_IDS,
  DOMAIN_PACKS,
  validateGraph,
  indexGraph,
  rankUniverses,
} from '../src/index.js';
import { decision, graph } from './helpers.js';

describe('priority category contract', () => {
  it('provides the six universal categories without imposing weights', () => {
    expect(CORE_CATEGORY_IDS).toEqual([
      'correctness-safety',
      'performance',
      'resource-footprint',
      'operability',
      'delivery-effort',
      'risk',
    ]);
    expect(axisCatalog().map((p) => p.axis)).toEqual([...CORE_CATEGORY_IDS]);
    expect(axisCatalog().some((p) => 'weight' in p)).toBe(false);
  });

  it('maps domain axes into the core vocabulary, with no automatic priority injection', () => {
    expect(DOMAIN_PACKS.embedded.map((p) => [p.axis, p.category])).toEqual([
      ['embedded.power', 'resource-footprint'],
      ['embedded.flash-ram', 'resource-footprint'],
      ['embedded.determinism', 'performance'],
      ['embedded.unit-cost', 'resource-footprint'],
      ['embedded.certification', 'risk'],
      ['embedded.supply-chain', 'risk'],
    ]);
    expect(DOMAIN_PACKS.web.map((p) => [p.axis, p.category])).toEqual([
      ['web.scale-cost', 'resource-footprint'],
      ['web.consistency', 'correctness-safety'],
      ['web.security-privacy', 'risk'],
    ]);
    const catalog = axisCatalog(['web', 'embedded', 'web']);
    expect(new Set(catalog.map((p) => p.axis)).size).toBe(15);
    expect(catalog).toHaveLength(15);
    const parsed = validateGraph(graph([decision('d', ['a', 'b'])], { domainPacks: ['web'] }));
    expect(parsed.ok && parsed.graph.priorities).toHaveLength(2);
  });

  it('accepts explicit project mappings', () => {
    const g = graph([decision('d', ['a', 'b'])], {
      priorities: [
        { axis: 'wake-to-unlock', category: 'performance', label: 'Wake to unlock', weight: 7 },
      ],
    });
    const parsed = validateGraph(g);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.graph.priorities[0]?.category).toBe('performance');
  });

  it('rejects invalid categories, built-in remapping, and disabled domain axes', () => {
    const base = graph([decision('d', ['a', 'b'])]);
    for (const priority of [
      { axis: 'custom', category: 'made-up' },
      { axis: 'performance', category: 'risk' },
      { axis: 'embedded.power', category: 'performance' },
      { axis: 'web.consistency' },
    ]) {
      expect(
        validateGraph({ ...base, priorities: [{ ...priority, label: 'Test', weight: 2 }] }).ok,
      ).toBe(false);
    }
    expect(
      validateGraph({
        ...base,
        domainPacks: ['web'],
        priorities: [
          {
            axis: 'web.consistency',
            category: 'correctness-safety',
            label: 'Consistency',
            weight: 2,
          },
        ],
      }).ok,
    ).toBe(true);
  });

  it('requires mappings and the current schema rather than retaining a legacy reader', () => {
    const g = graph([decision('d', ['a', 'b'])]);
    expect(validateGraph({ ...g, schema: 'forkmap.graph/v1' }).ok).toBe(false);
    expect(
      validateGraph({ ...g, priorities: [{ axis: 'custom', label: 'Custom', weight: 1 }] }).ok,
    ).toBe(false);
  });

  it('keeps explicitly mapped axes independent of category grouping in scoring', () => {
    const mapped = graph([
      decision('d', [
        { id: 'a', scores: { speed: 2, safety: -1 } },
        { id: 'b', scores: { speed: -1, safety: 2 } },
      ]),
    ]);
    const parsed = validateGraph(mapped);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.warnings).toEqual([]);
    expect(parsed.graph).toEqual(mapped);
    const ranked = rankUniverses(indexGraph(parsed.graph));
    expect(ranked.total).toBe(2);
    expect(ranked.approximate).toBe(false);
    expect(ranked.universes.map((u) => [u.universe.choices.d, u.score.weighted])).toEqual([
      ['a', 1],
      ['b', 0],
    ]);
  });
});
