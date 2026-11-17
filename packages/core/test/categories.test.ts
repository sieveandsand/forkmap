import { describe, expect, it } from 'vitest';
import {
  axisCatalog,
  CORE_CATEGORY_IDS,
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

  it('rejects invalid categories and remapping of universal axis IDs', () => {
    const base = graph([decision('d', ['a', 'b'])]);
    for (const priority of [
      { axis: 'custom', category: 'made-up' },
      { axis: 'performance', category: 'risk' },
      { axis: 'consistency' },
    ]) {
      expect(
        validateGraph({ ...base, priorities: [{ ...priority, label: 'Test', weight: 2 }] }).ok,
      ).toBe(false);
    }
  });

  it('accepts project-defined axes without domain selection or reserved domain mappings', () => {
    const base = graph([decision('d', ['a', 'b'])]);
    for (const axis of ['power', 'consistency', 'web.consistency', 'embedded.power']) {
      const priority = { axis, category: 'risk', label: 'Project assurance concern', weight: 2 };
      const parsed = validateGraph({ ...base, priorities: [priority] });
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.graph.priorities).toEqual([priority]);
    }
    expect(validateGraph({ ...base, domainPacks: ['web'] }).ok).toBe(false);
  });

  it('requires mappings and the current schema rather than retaining a legacy reader', () => {
    const g = graph([decision('d', ['a', 'b'])]);
    for (const schema of ['forkmap.graph/v1', 'forkmap.graph/v2'])
      expect(validateGraph({ ...g, schema }).ok).toBe(false);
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
    mapped.priorities.forEach((priority) => {
      priority.category = 'performance';
    });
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
