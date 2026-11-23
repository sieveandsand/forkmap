import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseGraphJson, type CoreCategory } from '@forkmap/core';
import { describe, expect, it } from 'vitest';
import {
  categoryOutlineReducer,
  initialCategoryOutline,
  tradeoffsByCategory,
} from '../src/model/tradeoffs';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');

function exampleOption(file: string, decisionId: string, optionId: string) {
  const parsed = parseGraphJson(readFileSync(join(examples, file), 'utf8'));
  if (!parsed.ok) throw new Error(`invalid example ${file}`);
  const decision = parsed.graph.decisions.find((row) => row.id === decisionId);
  const option = decision?.options.find((row) => row.id === optionId);
  if (!option) throw new Error(`missing ${decisionId}/${optionId}`);
  return { priorities: parsed.graph.priorities, option };
}

describe('tradeoffsByCategory', () => {
  it('groups every Caiman claim under universal categories without losing its authored content', () => {
    const { priorities, option } = exampleOption(
      'caiman-growing-boards.forkmap.json',
      'd1-pins',
      'd1-track-head',
    );
    const groups = tradeoffsByCategory(priorities, option.tradeoffs);

    expect(
      groups.map((group) => [
        group.label,
        group.rows.map((row) => `${row.priority.axis} ×${row.priority.weight}`),
      ]),
    ).toEqual([
      // Universal category order and authored priority order, not option tradeoff-array order.
      ['Correctness', ['agent-safety ×5', 'reproducibility ×4', 'rule-fit ×3']],
      ['Effort', ['growth ×4', 'simplicity ×2']],
    ]);
    expect(groups.flatMap((group) => group.rows)).toHaveLength(option.tradeoffs.length);
    for (const row of groups.flatMap((group) => group.rows)) {
      expect(row.tradeoff).toBe(
        option.tradeoffs.find((tradeoff) => tradeoff.axis === row.priority.axis),
      );
    }
  });

  it('omits empty categories and keeps a project-specific Risk priority under Risk', () => {
    const { priorities, option } = exampleOption(
      's32k344-keyless-entry.forkmap.json',
      'access',
      'access-digital',
    );
    const groups = tradeoffsByCategory(priorities, option.tradeoffs);

    expect(
      groups.map((group) => [
        group.category,
        group.rows.map((row) => [
          row.priority.axis,
          row.tradeoff.score,
          row.tradeoff.evidence.length,
        ]),
      ]),
    ).toEqual([
      ['correctness', [['correctness', 2, 2]]],
      ['effort', [['effort', -1, 2]]],
      ['risk', [['supply-chain', -1, 1]]],
    ]);
    expect(groups.flatMap((group) => group.rows)).toHaveLength(option.tradeoffs.length);
  });
});

describe('category outline state', () => {
  const categories: readonly CoreCategory[] = ['correctness', 'effort', 'risk'];

  it('starts with only the first category open and handles an empty outline', () => {
    expect(initialCategoryOutline(categories)).toEqual(['correctness']);
    expect(initialCategoryOutline([])).toEqual([]);
  });

  it('opens and closes individual native category disclosures', () => {
    let state = initialCategoryOutline(categories);
    state = categoryOutlineReducer(state, { type: 'set', category: 'effort', open: true });
    expect(state).toEqual(['correctness', 'effort']);
    state = categoryOutlineReducer(state, { type: 'set', category: 'correctness', open: false });
    expect(state).toEqual(['effort']);
  });

  it('expands all categories in universal order and collapses them all', () => {
    const initial = initialCategoryOutline(categories);
    const expanded = categoryOutlineReducer(initial, { type: 'set-all', categories, open: true });
    expect(expanded).toEqual(categories);
    expect(categoryOutlineReducer(expanded, { type: 'set-all', categories, open: false })).toEqual(
      [],
    );
  });

  it('does not rerender when a disclosure repeats its current state', () => {
    const initial = initialCategoryOutline(categories);
    expect(
      categoryOutlineReducer(initial, { type: 'set', category: 'correctness', open: true }),
    ).toBe(initial);
    expect(categoryOutlineReducer(initial, { type: 'set', category: 'effort', open: false })).toBe(
      initial,
    );
  });
});
