import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  indexGraph,
  parseGraphJson,
  rankUniverses,
  solveUniverse,
  type ForkGraph,
} from '@forkmap/core';
import { describe, expect, it } from 'vitest';
import { decision, graph } from '../../core/test/helpers';
import type { RankingSummary } from '../src/model/analysis';
import { changesFromRecommended, summarizePath } from '../src/model/path-summary';

function rankingFor(g: ForkGraph): RankingSummary {
  const ranking = rankUniverses(indexGraph(g));
  return {
    ...ranking,
    ranked: ranking.universes.length,
    top: ranking.universes.slice(0, 300),
    topContenders: ranking.universes.filter((u) => u.contender).slice(0, 60),
  };
}

function summarize(g: ForkGraph, picks: Record<string, string> = {}, ranking = rankingFor(g)) {
  const index = indexGraph(g);
  return summarizePath({
    index,
    picks,
    ranking,
    current: solveUniverse(index, { picks }),
    recommended: solveUniverse(index).universe,
  });
}

const parsed = parseGraphJson(
  readFileSync(
    join(import.meta.dirname, '../../../examples/s32k344-keyless-entry.forkmap.json'),
    'utf8',
  ),
);
if (!parsed.ok) throw new Error('Invalid example');
const keyless = parsed.graph;
const keylessRanking = rankingFor(keyless);

describe('existing example paths', () => {
  it('summarizes the recommended path from authored option data and priority judgments', () => {
    const result = summarize(keyless, {}, keylessRanking);
    expect(result.state).toBe('recommended');
    expect(result.steps).toHaveLength(12);
    expect(result.changeCount).toBe(0);
    expect(result.gains[0]).toMatchObject({ label: 'Correctness', score: 8 });
    expect(result.costs[0]).toMatchObject({ label: 'Volume unit cost', score: -4 });
    expect(result.budgets.filter((b) => b.status === 'unknown')).toHaveLength(1);
    expect(result.rank).toBe(48);
    expect(result.concerns).toHaveLength(5);
    expect(result.steps.every((step) => step.option?.summary)).toBe(true);
  });

  it('separates solver changes from picks and dropped conditional decisions', () => {
    const result = summarize(keyless, { access: 'access-lf' }, keylessRanking);
    expect(result).toMatchObject({
      state: 'custom',
      changeCount: 3,
      pickedChanges: 1,
      followOnChanges: 2,
      dropped: ['anchor-topology'],
    });
    expect(result.steps).toHaveLength(11);
    const index = indexGraph(keyless);
    expect(result.changeCount).toBe(
      changesFromRecommended(
        index,
        solveUniverse(index).universe,
        solveUniverse(index, { picks: { access: 'access-lf' } }).universe,
      ).length,
    );
  });

  it('flags a dominated pick without inferring contender status outside the kept ranking', () => {
    const result = summarize(keyless, { 'event-storage': 'buffer-stream' }, keylessRanking);
    expect(result.dominated.map((option) => option.id)).toEqual(['buffer-stream']);
    expect(result.contender).toBe(false);
    const omitted = summarize(
      keyless,
      { 'event-storage': 'buffer-stream' },
      {
        ...keylessRanking,
        top: [],
        topContenders: [],
        approximate: true,
      },
    );
    expect(omitted.contender).toBeUndefined();
    expect(omitted.rank).toBeUndefined();
    expect(omitted.standing).toBe('outside the approximate top 0');
  });
});

it('labels a single complete universe without an unhelpful standing', () => {
  expect(summarize(graph([decision('d', ['a'])]))).toMatchObject({
    state: 'only',
    headline: 'The only path',
    standing: '',
  });
});

it('names an all-pruned blocking decision and suppresses partial scores', () => {
  const result = summarize(graph([decision('d', [{ id: 'a', status: 'pruned' }])]));
  expect(result.state).toBe('incomplete');
  expect(result.missing.map((step) => step.decision.id)).toEqual(['d']);
  expect(result.violations).toEqual([]);
  expect(result.score).toBeNull();
  expect(result.gains).toEqual([]);
  expect(result.costs).toEqual([]);
  expect(result.standing).toBe('');
});

it('reports conflicting picks without presenting their gains as a viable path', () => {
  const g = graph([decision('d', ['a', 'b']), decision('e', ['c', 'f'])], {
    constraints: [{ kind: 'excludes', from: 'a', to: ['c'], reason: 'Incompatible protocols' }],
  });
  const result = summarize(g, { d: 'a', e: 'c' });
  expect(result.state).toBe('inconsistent');
  expect(result.violations[0]?.message).toContain('Incompatible protocols');
  expect(result.score).toBeNull();
  expect(result.gains).toEqual([]);
  expect(result.standing).toBe('');
});

it('counts newly applicable decisions and omits inactive choices and their concerns', () => {
  const g = graph([
    decision('d', [{ id: 'a', status: 'recommended' }, 'b']),
    decision('e', ['c'], ['b']),
  ]);
  g.decisions[1]!.options[0]!.concerns = { security: ['Needs a key'] };
  expect(summarize(g).concerns).toEqual([]);
  const result = summarize(g, { d: 'b' });
  expect(result).toMatchObject({
    changeCount: 2,
    pickedChanges: 1,
    followOnChanges: 1,
    inactive: [],
  });
  expect(result.steps[1]).toMatchObject({ change: 'only-b', source: 'solver' });
  expect(result.concerns[0]).toMatchObject({
    kind: 'security',
    text: 'Needs a key',
    option: { id: 'c' },
  });
});

it('orders net priorities by weighted contribution, preserving graph order on ties', () => {
  const g = graph([decision('d', [{ id: 'a', scores: { speed: 1, safety: 2 } }])]);
  expect(summarize(g).gains.map((axis) => axis.axis)).toEqual(['speed', 'safety']);
  g.priorities[1]!.weight = 3;
  expect(summarize(g).gains.map((axis) => axis.axis)).toEqual(['safety', 'speed']);
});
