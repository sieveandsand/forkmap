import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CORE_CATEGORY_IDS, parseGraphJson, type Priority } from '@forkmap/core';
import { describe, expect, it } from 'vitest';
import { categoryTitle, ownLabel, prioritiesByCategory } from '../src/model/categories';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');

describe('categoryTitle', () => {
  it('names the universal category behind each project priority tooltip', () => {
    // Category names as published in the README's "Priority categories" section.
    expect(CORE_CATEGORY_IDS.map(categoryTitle)).toEqual([
      'Universal category: Correctness and safety',
      'Universal category: Performance',
      'Universal category: Resource footprint',
      'Universal category: Operability',
      'Universal category: Delivery effort',
      'Universal category: Risk',
    ]);
  });
});

describe('prioritiesByCategory', () => {
  const priorities: Priority[] = [
    { axis: 'audit', label: 'Audit trail', category: 'operability', weight: 2 },
    { axis: 'flash-ram', label: 'Flash / RAM', category: 'resource-footprint', weight: 4 },
    { axis: 'boot', label: 'Boot time', category: 'performance', weight: 3 },
    { axis: 'energy', label: 'Energy demand', category: 'resource-footprint', weight: 2 },
  ];

  it('names each used category once, in the universal order, with its priorities beneath', () => {
    expect(
      prioritiesByCategory(priorities).map((g) => [
        g.label,
        g.priorities.map((p) => `${p.label} ×${p.weight}`),
      ]),
    ).toEqual([
      // Universal order from the README, not authored order; unused categories are omitted.
      ['Performance', ['Boot time ×3']],
      ['Resource footprint', ['Flash / RAM ×4', 'Energy demand ×2']],
      ['Operability', ['Audit trail ×2']],
    ]);
  });

  it('keeps every priority of a tracked example exactly once', () => {
    const parsed = parseGraphJson(
      readFileSync(join(examples, 's32k344-keyless-entry.forkmap.json'), 'utf8'),
    );
    if (!parsed.ok) throw new Error('invalid example');
    const authored = parsed.graph.priorities;
    const listed = prioritiesByCategory(authored).flatMap((g) => g.priorities);
    expect(listed).toHaveLength(authored.length);
    expect(new Set(listed)).toEqual(new Set(authored));
  });
});

describe('ownLabel', () => {
  it('drops a label that only restates its category header, keeping project names', () => {
    const parsed = parseGraphJson(
      readFileSync(join(examples, 's32k344-keyless-entry.forkmap.json'), 'utf8'),
    );
    if (!parsed.ok) throw new Error('invalid example');
    expect(parsed.graph.priorities.map((p) => [p.axis, ownLabel(p)])).toEqual([
      ['correctness-safety', undefined],
      ['unlock-latency', 'Unlock latency'],
      ['operability', undefined],
      ['delivery-effort', undefined],
      ['risk', undefined],
      ['power', 'Power budget'],
      ['flash-ram', 'Flash / RAM'],
      ['determinism', 'Real-time determinism'],
      ['unit-cost', 'Volume unit cost'],
      ['certification', 'Certification considerations'],
      ['supply-chain', 'Supply chain'],
    ]);
  });

  it('keeps a custom label on a universal axis', () => {
    expect(ownLabel({ axis: 'risk', label: 'Schedule risk', category: 'risk', weight: 1 })).toBe(
      'Schedule risk',
    );
  });
});
