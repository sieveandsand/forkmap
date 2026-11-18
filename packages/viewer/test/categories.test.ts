import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGraphJson, type Priority } from '@forkmap/core';
import { describe, expect, it } from 'vitest';
import { categoryTitle, groupByCategory } from '../src/model/categories';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');

const priorities: Priority[] = [
  { axis: 'boot-time', label: 'Boot time', category: 'performance', weight: 3 },
  { axis: 'flash-ram', label: 'Flash / RAM', category: 'resource-footprint', weight: 4 },
  { axis: 'p95', label: 'p95 latency', category: 'performance', weight: 2 },
  { axis: 'energy', label: 'Energy demand', category: 'resource-footprint', weight: 1 },
  { axis: 'audit', label: 'Audit trail', category: 'operability', weight: 2 },
];

describe('groupByCategory', () => {
  it('names each universal category once and keeps authored priority order inside it', () => {
    const groups = groupByCategory(priorities, (p) => p.category);
    expect(groups.map((g) => [g.label, g.items.map((p) => p.label)])).toEqual([
      ['Performance', ['Boot time', 'p95 latency']],
      ['Resource footprint', ['Flash / RAM', 'Energy demand']],
      ['Operability', ['Audit trail']],
    ]);
  });

  it('keeps per-priority values separate instead of merging them per category', () => {
    const rows = priorities.map((p) => ({ axis: p.axis, category: p.category, score: p.weight }));
    const groups = groupByCategory(rows, (r) => r.category);
    const footprint = groups.find((g) => g.category === 'resource-footprint')!;
    expect(footprint.items.map((r) => r.score)).toEqual([4, 1]);
  });

  it('places every priority of a tracked example in exactly one group', () => {
    const parsed = parseGraphJson(
      readFileSync(join(examples, 's32k344-keyless-entry.forkmap.json'), 'utf8'),
    );
    if (!parsed.ok) throw new Error('invalid example');
    const { priorities: authored } = parsed.graph;
    const groups = groupByCategory(authored, (p) => p.category);
    expect(groups.flatMap((g) => g.items).sort((a, b) => a.axis.localeCompare(b.axis))).toEqual(
      [...authored].sort((a, b) => a.axis.localeCompare(b.axis)),
    );
    expect(groups).toHaveLength(new Set(authored.map((p) => p.category)).size);
    for (const group of groups) {
      expect(group.items.every((p) => p.category === group.category)).toBe(true);
    }
  });
});

describe('categoryTitle', () => {
  it('names the universal category for tooltips on project priority labels', () => {
    expect(categoryTitle('resource-footprint')).toBe('Universal category: Resource footprint');
    expect(categoryTitle('correctness-safety')).toBe('Universal category: Correctness and safety');
  });
});
