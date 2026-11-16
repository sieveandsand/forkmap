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
  scoreUniverse,
  solveUniverse,
  TOP_UNIVERSES,
  universeKey,
  universePath,
  type GraphIndex,
  type Ranking,
  type UniverseScore,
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

  it('skips pruned options and honours the limit', () => {
    const index = fixture();
    expect(enumerateUniverses(index).universes.some((u) => u.choices.storage === 'files')).toBe(
      false,
    );
    const limited = enumerateUniverses(index, { limit: 3 });
    expect(limited.universes).toHaveLength(3);
    expect(limited.truncated).toBe(true);
  });
});

/**
 * a: a1 (recommended) | a2;  b: b1 | b2 (recommended);  c: c1 | c2, only if b1.
 * a1 requires c1, so a1 is only possible through b1, which unlocks c.
 */
function trailingConditional() {
  return indexGraph(
    graph(
      [
        decision('a', [{ id: 'a1', status: 'recommended' }, 'a2']),
        decision('b', ['b1', { id: 'b2', status: 'recommended', scores: { speed: 2 } }]),
        decision('c', ['c1', 'c2'], ['b1']),
      ],
      { constraints: [{ kind: 'requires', from: 'a1', to: ['c1'], reason: 'a1 needs c1' }] },
    ),
  );
}

describe('a requires constraint on a trailing conditional decision', () => {
  it('is enforced when the conditional decision does not apply', () => {
    const index = trailingConditional();
    expect(keys(index, enumerateUniverses(index).universes)).toEqual(
      ['a1|b1|c1', 'a2|b1|c1', 'a2|b1|c2', 'a2|b2'].sort(),
    );
  });

  it('steers the solver to the option that unlocks the required one', () => {
    const result = solveUniverse(trailingConditional());
    expect(result.consistent).toBe(true);
    expect(result.violations).toEqual([]);
    expect(result.universe.choices).toEqual({ a: 'a1', b: 'b1', c: 'c1' });
  });
});

describe('bounded enumeration', () => {
  const decisions = Array.from({ length: 20 }, (_, d) =>
    decision(
      `d${d}`,
      [0, 1, 2, 3].map((o) => `d${d}-o${o}`),
    ),
  );

  it('prunes contradictory requirements before exploring the intervening decisions', () => {
    const index = indexGraph(
      graph(decisions, {
        constraints: [
          { kind: 'requires', from: 'd0-o0', to: ['d19-o0'], reason: 'r' },
          { kind: 'requires', from: 'd0-o0', to: ['d19-o1'], reason: 'r' },
        ],
      }),
    );
    const result = enumerateUniverses(index);
    expect(result.truncated).toBe(true);
    expect(result.universes).toHaveLength(20_000);
    expect(result.universes.every((u) => u.choices.d0 !== 'd0-o0')).toBe(true);
    const ranking = rankUniverses(index);
    expect(ranking.total).toBe(20_000);
    expect(ranking.truncated).toBe(true);
    expect(ranking.universes.length).toBeGreaterThan(0);
    expect(ranking.universes.every((u) => u.universe.choices.d0 !== 'd0-o0')).toBe(true);
  });

  it('marks the count partial when unsuccessful work exhausts the budget', () => {
    const targets = ['d18-o0', 'd19-o0'];
    const index = indexGraph(
      graph(decisions, {
        constraints: [0, 1, 2, 3].flatMap((o) => [
          { kind: 'requires' as const, from: `d0-o${o}`, to: targets, reason: 'r' },
          { kind: 'excludes' as const, from: `d0-o${o}`, to: targets, reason: 'r' },
        ]),
      }),
    );
    const result = enumerateUniverses(index);
    expect(result.universes).toEqual([]);
    expect(result.truncated).toBe(true);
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
    const { universe, consistent } = solveUniverse(index);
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

  it('marks exactly the universes nothing beats on every axis as contenders', () => {
    // (speed, safety) by hand: sql|raw|grpc|redis (6,1), sql|prisma|grpc|redis (5,2),
    // sql|prisma|rest|redis (4,3) and sql|prisma|rest|none (2,4) are not beaten by any other.
    const index = fixture();
    const ranking = rankUniverses(index);
    expect(ranking.universes.filter((u) => u.contender).map((u) => u.key)).toEqual([
      'sql|raw|grpc|redis',
      'sql|prisma|grpc|redis',
      'sql|prisma|rest|redis',
      'sql|prisma|rest|none',
    ]);
    expect(ranking.contenders).toBe(4);
    expect(ranking.total).toBe(8);
    expect(ranking.truncated).toBe(false);
  });
});

const WIDE_OPTIONS = [
  { speed: 1, safety: -1 },
  { speed: -1, safety: 2 },
  { speed: 0, safety: 0 },
  { speed: -2, safety: 1 },
];

/**
 * d0 lists its best option last; d1–d7 have four options each; d8 only applies after d7-o0.
 * d1-o1 excludes d2-o1, and d6-o3 requires d8-o1 (a trailing conditional decision).
 * 84,480 consistent universes, far beyond the enumeration limit.
 */
function wideIndex() {
  const decisions = [
    decision('d0', [
      { id: 'd0-o0', scores: { speed: -2 } },
      { id: 'd0-o1', scores: { speed: -1 } },
      { id: 'd0-o2', scores: { speed: 0 } },
      { id: 'd0-o3', scores: { speed: 2 } },
    ]),
  ];
  for (let d = 1; d <= 8; d++) {
    decisions.push(
      decision(
        `d${d}`,
        WIDE_OPTIONS.map((scores, o) => ({ id: `d${d}-o${o}`, scores })),
        d === 8 ? ['d7-o0'] : undefined,
      ),
    );
  }
  return indexGraph(
    graph(decisions, {
      constraints: [
        { kind: 'excludes', from: 'd1-o1', to: ['d2-o1'], reason: 'r' },
        { kind: 'requires', from: 'd6-o3', to: ['d8-o1'], reason: 'r' },
      ],
    }),
  );
}

/** Every consistent universe, enumerated without a limit and kept only if fully consistent. */
function scoreEveryUniverse(index: GraphIndex): UniverseScore[] {
  return enumerateUniverses(index, { limit: 1_000_000 })
    .universes.filter((universe) => checkUniverse(index, universe).consistent)
    .map((universe) => scoreUniverse(index, universe));
}

/** The ranked universes are consistent and score exactly the best of every universe. */
function expectExactTop(index: GraphIndex, ranking: Ranking, scored: UniverseScore[]) {
  const best = scored
    .map((score) => score.weighted)
    .sort((a, b) => b - a)
    .slice(0, TOP_UNIVERSES);
  expect(ranking.universes).toHaveLength(best.length);
  ranking.universes.forEach((ranked, i) => {
    expect(ranked.rank).toBe(i + 1);
    expect(ranked.score.weighted).toBeCloseTo(best[i] ?? Number.NaN, 9);
    expect(checkUniverse(index, ranked.universe).consistent).toBe(true);
  });
}

/** A ranked universe is a contender exactly when no universe at all beats it on every axis. */
function expectExactContenders(ranking: Ranking, scored: UniverseScore[]) {
  const vectors = new Set(scored.map((score) => score.axes.map((a) => a.score).join(',')));
  const points = [...vectors].map((v) => v.split(',').map(Number));
  for (const ranked of ranking.universes) {
    const mine = ranked.score.axes.map((a) => a.score);
    const beaten = points.some(
      (other) =>
        other.every((value, i) => value >= (mine[i] ?? 0)) &&
        other.some((value, i) => value > (mine[i] ?? 0)),
    );
    expect(ranked.contender).toBe(!beaten);
  }
  expect(ranking.contenders).toBe(ranking.universes.filter((u) => u.contender).length);
  expect(ranking.contenders).toBeGreaterThan(0);
}

describe('ranking more universes than can be enumerated', () => {
  const index = wideIndex();
  const ranking = rankUniverses(index);
  const scored = scoreEveryUniverse(index);

  it('counts up to the limit and ranks the exact best universes', () => {
    expect(scored).toHaveLength(84_480);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    expect(ranking.total).toBe(20_000);
    expect(ranking.universes).toHaveLength(TOP_UNIVERSES);
    // By hand: d0-o3 (4/3) and o0 everywhere else (1/3 each, d8 applies after d7-o0) = 4.
    expect(ranking.universes[0]?.universe.choices).toEqual({
      d0: 'd0-o3',
      d1: 'd1-o0',
      d2: 'd2-o0',
      d3: 'd3-o0',
      d4: 'd4-o0',
      d5: 'd5-o0',
      d6: 'd6-o0',
      d7: 'd7-o0',
      d8: 'd8-o0',
    });
    expect(ranking.universes[0]?.score.weighted).toBeCloseTo(4);
    expectExactTop(index, ranking, scored);
  });

  it('recommends the universe ranked first', () => {
    expect(universeKey(index, solveUniverse(index).universe)).toBe(ranking.universes[0]?.key);
  });

  it('marks contenders among the ranked universes against every universe', () => {
    expectExactContenders(ranking, scored);
  });
});

const POOR = { speed: -2, safety: -2 };

/**
 * Two traps for the search bound, around four unscored decisions d3–d6 (256 ties):
 * d0-o0 excludes d1-o0 and d0-o1 requires it; d7-o0 requires d2-o1. The best universe takes
 * d0-o1, d1-o0, d2-o1 and d7-o0, though d0-o1 and d2-o1 score below the options searched
 * before them, so a bound that rules out too much in either direction of `requires` misses it.
 */
function trapIndex() {
  const scored = (id: string, options: Record<string, number>[]) =>
    decision(
      id,
      options.map((scores, o) => ({ id: `${id}-o${o}`, scores })),
    );
  const unscored = (id: string) =>
    decision(
      id,
      [0, 1, 2, 3].map((o) => `${id}-o${o}`),
    );
  return indexGraph(
    graph(
      [
        scored('d0', [{ speed: 2 }, { speed: -2 }, POOR, POOR]),
        scored('d1', [{ speed: 2 }, POOR, POOR, POOR]),
        scored('d2', [{ speed: 2 }, { speed: -1 }, POOR, POOR]),
        unscored('d3'),
        unscored('d4'),
        unscored('d5'),
        unscored('d6'),
        scored('d7', [{ speed: 2 }, POOR, POOR, POOR]),
      ],
      {
        constraints: [
          { kind: 'excludes', from: 'd0-o0', to: ['d1-o0'], reason: 'r' },
          { kind: 'requires', from: 'd0-o1', to: ['d1-o0'], reason: 'r' },
          { kind: 'requires', from: 'd7-o0', to: ['d2-o1'], reason: 'r' },
        ],
      },
    ),
  );
}

const CHAIN_SPEED = [2, 1, 0, -2];

/**
 * `count` decisions of four options scored speed +2, +1, 0, −2. Option o0 of each of the first
 * `sources` decisions requires option o3 of the decision `gap` places later, or with `spread`, of
 * either of the two decisions from there.
 */
function requiresChain(count: number, sources: number, gap: number, spread = false) {
  const decisions = Array.from({ length: count }, (_, d) =>
    decision(
      `d${d}`,
      CHAIN_SPEED.map((speed, o) => ({ id: `d${d}-o${o}`, scores: { speed } })),
    ),
  );
  const constraints = Array.from({ length: sources }, (_, d) => ({
    kind: 'requires' as const,
    from: `d${d}-o0`,
    to: spread ? [`d${d + gap}-o3`, `d${d + gap + 1}-o3`] : [`d${d + gap}-o3`],
    reason: 'r',
  }));
  return indexGraph(graph(decisions, { constraints }));
}

/** Universes per total speed, as the product of independent parts' generating functions. */
function speedCounts(parts: number[][]): Map<number, number> {
  let counts = new Map([[0, 1]]);
  for (const part of parts) {
    const next = new Map<number, number>();
    for (const [total, count] of counts) {
      for (const speed of part) next.set(total + speed, (next.get(total + speed) ?? 0) + count);
    }
    counts = next;
  }
  return counts;
}

describe('ranking a constrained graph with more universes than can be enumerated', () => {
  it('keeps the exact best universes while ruling out options for later decisions', () => {
    const index = trapIndex();
    const ranking = rankUniverses(index);
    const scored = scoreEveryUniverse(index);
    // By hand: (d0, d1) pairs 3 + 1 + 4 + 4, (d2, d7) pairs 3 + 4 + 3 + 3, times 256.
    expect(scored).toHaveLength(12 * 13 * 256);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    // By hand: −4/3 + 4/3 for d0-o1 and d1-o0, −2/3 + 4/3 for d2-o1 and d7-o0.
    expect(ranking.universes[0]?.score.weighted).toBeCloseTo(2 / 3, 9);
    expect(ranking.universes[0]?.universe.choices).toMatchObject({
      d0: 'd0-o1',
      d1: 'd1-o0',
      d2: 'd2-o1',
      d7: 'd7-o0',
    });
    expectExactTop(index, ranking, scored);
    expectExactContenders(ranking, scored);
  });

  it('ranks the exact best when early options require options many decisions later', () => {
    const index = requiresChain(20, 6, 14);
    const ranking = rankUniverses(index);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    // Oracle: each (d, d+14) pair and each of the eight free decisions is independent. A pair
    // takes any two speeds, except +2 at d with anything but −2 at d+14.
    const pair = CHAIN_SPEED.flatMap((a) =>
      CHAIN_SPEED.filter((b) => a !== 2 || b === -2).map((b) => a + b),
    );
    const counts = speedCounts([...Array<number[]>(6).fill(pair), ...Array(8).fill(CHAIN_SPEED)]);
    const expected = [...counts]
      .sort(([a], [b]) => b - a)
      .flatMap(([speed, count]) => Array<number>(Math.min(count, TOP_UNIVERSES)).fill(speed))
      .slice(0, TOP_UNIVERSES);
    // By hand: o1 at each source and o0 everywhere else, speed 6 × 1 + 14 × 2 = 34, is unique.
    expect(expected[0]).toBe(34);
    expect(counts.get(34)).toBe(1);
    expect(ranking.universes.map((u) => u.score.weighted)).toEqual(
      expected.map((speed) => expect.closeTo((2 * speed) / 3, 9)),
    );
    for (const ranked of ranking.universes) {
      expect(checkUniverse(index, ranked.universe).consistent).toBe(true);
    }
    // Safety is zero everywhere, so only the fastest universe is a contender.
    expect(ranking.contenders).toBe(1);
  });

  it('labels the ranking approximate when the search budget runs out', () => {
    // Targets spread over two decisions narrow neither, so the bound cannot cut these branches.
    const index = requiresChain(20, 4, 14, true);
    const ranking = rankUniverses(index);
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(true);
    expect(ranking.universes.length).toBeGreaterThan(0);
    // By hand, the best universe takes o1 at each source and o0 everywhere else: speed 36.
    expect(ranking.universes[0]?.score.weighted).toBeLessThanOrEqual((2 * 36) / 3 + 1e-9);
    for (const ranked of ranking.universes) {
      expect(checkUniverse(index, ranked.universe).consistent).toBe(true);
    }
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

it('builds only distinct continuations for sixteen deeply nested decisions', () => {
  const index = indexGraph(
    graph(
      Array.from({ length: 16 }, (_, d) =>
        decision(
          `d${d}`,
          [0, 1, 2, 3].map((o) => `d${d}-o${o}`),
          d === 0 ? undefined : [0, 1, 2].map((o) => `d${d - 1}-o${o}`),
        ),
      ),
    ),
  );
  const edges = flowEdges(index);
  expect(edges).toHaveLength(129);
  for (let d = 0; d < 16; d++) {
    for (let o = 0; o < 4; o++) {
      expect(edges.filter((e) => e.source === `d${d}-o${o}`).map((e) => e.target)).toEqual([
        d < 15 && o < 3 ? `d${d + 1}` : END_NODE_ID,
      ]);
    }
  }
});

it('matches complete paths across overlapping conditional siblings and pruned ancestors', () => {
  const index = indexGraph(
    graph([
      decision('root', ['a', 'b', { id: 'c', status: 'pruned' }]),
      decision('child', ['x', 'y'], ['a', 'b']),
      decision('nested', ['n', 'm'], ['x']),
      decision('sibling', ['p', 'q'], ['b', 'c']),
      decision('unreachable', ['u', 'v'], ['c']),
      decision('last', ['l', 'r']),
    ]),
  );
  const expected = new Set(
    enumerateUniverses(index).universes.flatMap((u) => universePath(index, u).edges),
  );
  const routes = flowEdges(index)
    .filter((e) => e.kind !== 'branch')
    .map((e) => e.id);
  const expectedRoutes = [...expected].filter((id) => !index.decisions.has(id.split('->')[0]!));
  expect(new Set(routes)).toEqual(new Set(expectedRoutes));
});
