import { describe, expect, it } from 'vitest';
import {
  checkUniverse,
  compareUniverses,
  END_NODE_ID,
  enumerateUniverses,
  FEATURE_NODE_ID,
  flowEdges,
  indexGraph,
  rankUniverses,
  recommendedUniverse,
  scoreUniverse,
  solveUniverse,
  universeKey,
  universePath,
} from '../src/index.js';
import { decision, graph } from './helpers.js';

/**
 * storage: sql | kv | files(pruned)
 *   sql unlocks orm: prisma | raw
 * api: rest | grpc
 * cache: none | redis
 * constraints: grpc excludes files-like nothing; kv requires redis; raw excludes rest
 */
function fixture() {
  return indexGraph(
    graph(
      [
        decision('storage', [
          { id: 'sql', status: 'recommended', scores: { speed: 1, safety: 2 } },
          { id: 'kv', scores: { speed: 2, safety: 0 } },
          { id: 'files', status: 'pruned', scores: { speed: 2 } },
        ]),
        decision(
          'orm',
          [
            { id: 'prisma', scores: { speed: 1 } },
            { id: 'raw', scores: { speed: 2, safety: -1 } },
          ],
          ['sql'],
        ),
        decision('api', [
          { id: 'rest', scores: { speed: 0, safety: 1 } },
          { id: 'grpc', scores: { speed: 1, safety: 0 } },
        ]),
        decision('cache', [
          { id: 'none', scores: { safety: 1 } },
          { id: 'redis', scores: { speed: 2 } },
        ]),
      ],
      {
        constraints: [
          { kind: 'requires', from: 'kv', to: ['redis'], reason: 'kv needs a cache' },
          { kind: 'excludes', from: 'raw', to: ['rest'], reason: 'raw SQL only behind gRPC' },
        ],
      },
    ),
  );
}

const keys = (
  index: ReturnType<typeof fixture>,
  universes: { choices: Record<string, string> }[],
) => universes.map((u) => universeKey(index, u)).sort();

describe('flow order', () => {
  it('places conditional decisions right after their parent', () => {
    expect(fixture().sequence).toEqual(['storage', 'orm', 'api', 'cache']);
  });
});

describe('enumerateUniverses', () => {
  it('enumerates complete paths that respect conditional decisions and constraints', () => {
    const index = fixture();
    const { universes, truncated } = enumerateUniverses(index);
    expect(truncated).toBe(false);
    expect(keys(index, universes)).toEqual(
      [
        // sql + prisma: any api, any cache
        'sql|prisma|rest|none',
        'sql|prisma|rest|redis',
        'sql|prisma|grpc|none',
        'sql|prisma|grpc|redis',
        // sql + raw excludes rest
        'sql|raw|grpc|none',
        'sql|raw|grpc|redis',
        // kv requires redis; orm does not apply
        'kv|rest|redis',
        'kv|grpc|redis',
      ].sort(),
    );
    for (const universe of universes) expect(checkUniverse(index, universe).consistent).toBe(true);
  });

  it('skips pruned options unless asked, and honours the limit', () => {
    const index = fixture();
    const withPruned = enumerateUniverses(index, { includePruned: true });
    expect(withPruned.universes.some((u) => u.choices.storage === 'files')).toBe(true);
    const limited = enumerateUniverses(index, { limit: 3 });
    expect(limited.universes).toHaveLength(3);
    expect(limited.truncated).toBe(true);
  });
});

describe('checkUniverse', () => {
  it('reports missing, extraneous and violating choices', () => {
    const index = fixture();
    const check = checkUniverse(index, {
      choices: { storage: 'kv', orm: 'raw', api: 'rest', cache: 'none' },
    });
    expect(check.consistent).toBe(false);
    expect(check.extraneous).toEqual(['orm']);
    expect(check.violations.map((v) => v.message)).toEqual([
      'Option kv requires Option redis: kv needs a cache',
    ]);
    expect(checkUniverse(index, { choices: { storage: 'sql' } }).missing).toEqual([
      'orm',
      'api',
      'cache',
    ]);
  });
});

describe('solveUniverse', () => {
  it('prefers recommended options, then the best weighted score', () => {
    const index = fixture();
    const { universe, consistent } = recommendedUniverse(index);
    expect(consistent).toBe(true);
    // raw scores higher than prisma but excludes rest; grpc beats rest on weighted score anyway.
    expect(universe.choices).toEqual({ storage: 'sql', orm: 'raw', api: 'grpc', cache: 'redis' });
  });

  it('keeps picks and repairs the rest around them', () => {
    const index = fixture();
    const result = solveUniverse(index, { picks: { storage: 'kv', api: 'rest' } });
    expect(result.consistent).toBe(true);
    expect(result.universe.choices).toEqual({ storage: 'kv', api: 'rest', cache: 'redis' });
  });

  it('ignores picks for decisions that no longer apply', () => {
    const index = fixture();
    const result = solveUniverse(index, { picks: { storage: 'kv', orm: 'prisma' } });
    expect(result.ignoredPicks).toEqual(['orm']);
    expect(result.universe.choices.orm).toBeUndefined();
  });

  it('reports violations when the picks themselves conflict', () => {
    const index = fixture();
    const result = solveUniverse(index, { picks: { storage: 'sql', orm: 'raw', api: 'rest' } });
    expect(result.consistent).toBe(false);
    expect(result.universe.choices).toMatchObject({ storage: 'sql', orm: 'raw', api: 'rest' });
    expect(result.violations.map((v) => v.constraint.reason)).toEqual(['raw SQL only behind gRPC']);
  });
});

describe('scoring and ranking', () => {
  it('sums tradeoff scores per axis and weights them', () => {
    const index = fixture();
    const score = scoreUniverse(index, { choices: { storage: 'kv', api: 'grpc', cache: 'redis' } });
    expect(score.axes.map((a) => [a.axis, a.score])).toEqual([
      ['speed', 5],
      ['safety', 0],
    ]);
    expect(score.weighted).toBeCloseTo((2 * 5 + 1 * 0) / 3);
  });

  it('ranks by weighted score and marks Pareto contenders', () => {
    const index = fixture();
    const ranking = rankUniverses(index);
    expect(ranking.universes).toHaveLength(8);
    const weighted = ranking.universes.map((u) => u.score.weighted);
    expect([...weighted].sort((a, b) => b - a)).toEqual(weighted);
    expect(ranking.universes[0]?.rank).toBe(1);
    expect(ranking.universes[0]?.contender).toBe(true);
    for (const ranked of ranking.universes.filter((u) => !u.contender)) {
      const vector = ranked.score.axes.map((a) => a.score);
      const beaten = ranking.universes.some(
        (other) =>
          other.contender &&
          other.score.axes.every((a, i) => a.score >= (vector[i] ?? 0)) &&
          other.score.axes.some((a, i) => a.score > (vector[i] ?? 0)),
      );
      expect(beaten).toBe(true);
    }
    expect(ranking.contenders).toBe(ranking.universes.filter((u) => u.contender).length);
  });
});

describe('compareUniverses', () => {
  it('diffs decisions, including conditional ones present on one side only', () => {
    const index = fixture();
    const a = { choices: { storage: 'sql', orm: 'prisma', api: 'rest', cache: 'none' } };
    const b = { choices: { storage: 'kv', api: 'rest', cache: 'redis' } };
    const comparison = compareUniverses(index, a, b);
    expect(comparison.decisions.map((d) => [d.decision, d.kind])).toEqual([
      ['storage', 'different'],
      ['orm', 'only-a'],
      ['api', 'same'],
      ['cache', 'different'],
    ]);
    expect(comparison.counts).toEqual({ same: 1, different: 2, onlyA: 1, onlyB: 0 });
    expect(comparison.decisions[0]?.axisDeltas).toEqual([
      { axis: 'speed', delta: 1 },
      { axis: 'safety', delta: -2 },
    ]);
    const speed = comparison.axes.find((axis) => axis.axis === 'speed');
    expect(speed).toMatchObject({ a: 2, b: 4, delta: 2 });
    expect(comparison.weighted.delta).toBeCloseTo(comparison.weighted.b - comparison.weighted.a);
  });
});

describe('flow graph', () => {
  it('connects options to the next applicable decision and ends pruned branches', () => {
    const index = fixture();
    const edges = flowEdges(index).map(
      (e) => `${e.source}->${e.target}${e.unlocks ? ' (unlocks)' : ''}`,
    );
    expect(edges).toEqual([
      `${FEATURE_NODE_ID}->storage`,
      'storage->sql',
      'sql->orm (unlocks)',
      'storage->kv',
      'kv->api',
      'storage->files',
      'orm->prisma',
      'prisma->api',
      'orm->raw',
      'raw->api',
      'api->rest',
      'rest->cache',
      'api->grpc',
      'grpc->cache',
      'cache->none',
      `none->${END_NODE_ID}`,
      'cache->redis',
      `redis->${END_NODE_ID}`,
    ]);
  });

  it('maps a universe to a path made of existing edges', () => {
    const index = fixture();
    const universe = { choices: { storage: 'sql', orm: 'raw', api: 'grpc', cache: 'redis' } };
    const path = universePath(index, universe);
    expect(path.nodes).toEqual([
      FEATURE_NODE_ID,
      'storage',
      'sql',
      'orm',
      'raw',
      'api',
      'grpc',
      'cache',
      'redis',
      END_NODE_ID,
    ]);
    const ids = new Set(flowEdges(index).map((e) => e.id));
    for (const edge of path.edges) expect(ids.has(edge)).toBe(true);
  });

  it('gives an option in a nested branch one edge per possible continuation', () => {
    // b and c both unlock d2; only c also unlocks d3. Options of d2 can continue to d3 or skip it.
    const index = indexGraph(
      graph([
        decision('d1', ['a', 'b', 'c']),
        decision('d2', ['x', 'y'], ['b', 'c']),
        decision('d3', ['p', 'q'], ['c']),
        decision('d4', ['m', 'n']),
      ]),
    );
    const targets = flowEdges(index)
      .filter((e) => e.source === 'x')
      .map((e) => e.target)
      .sort();
    expect(targets).toEqual(['d3', 'd4']);
    const all = new Set(flowEdges(index).map((e) => e.id));
    for (const universe of enumerateUniverses(index).universes) {
      for (const edge of universePath(index, universe).edges) expect(all.has(edge)).toBe(true);
    }
  });
});
