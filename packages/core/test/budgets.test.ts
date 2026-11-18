import { describe, expect, it } from 'vitest';
import {
  checkOptionBudgets,
  checkUniverse,
  computeDominance,
  convertBudgetUnit,
  enumerateUniverses,
  indexGraph,
  rankUniverses,
  solveUniverse,
  universeBudgetChecks,
  validateGraph,
  type Budget,
  type BudgetMeasurement,
} from '../src/index.js';
import { decision, graph } from './helpers.js';

const budget: Budget = {
  id: 'latency-limit',
  label: 'Latency',
  decision: 'd',
  axis: 'speed',
  metric: 'latency',
  operator: '<=',
  value: 1,
  unit: 'ms',
  description: 'One option of decision d only.',
};
function measured(
  value: number,
  unit = 'ms',
  basis: BudgetMeasurement['basis'] = 'measured',
): BudgetMeasurement {
  return {
    metric: 'latency',
    value,
    unit,
    basis,
    evidence: [
      {
        kind:
          basis === 'measured' ? 'benchmark' : basis === 'documented' ? 'document' : 'reasoning',
        ref: 'Test observation contract',
      },
    ],
  };
}
function fixture(values: (BudgetMeasurement | undefined)[], limit = budget) {
  const d = decision(
    'd',
    values.map((_, i) => ({ id: `o${i}`, scores: { speed: 2 - i } })),
  );
  d.options.forEach((o, i) => {
    if (values[i]) o.measurements = [values[i]!];
  });
  return graph([d], { budgets: [limit] });
}

describe('per-decision hard budgets', () => {
  it('checks named memory and time quantities independently of project axes and categories', () => {
    const d = decision('worker', ['boundary', 'too-large', 'estimated', 'other-condition']);
    const memory = {
      metric: 'buffer-reserve',
      value: 65536,
      unit: 'B',
      basis: 'documented' as const,
      evidence: [
        {
          kind: 'document' as const,
          ref: 'Synthetic allocation: 64 KiB reserved for this worker buffer.',
        },
      ],
    };
    const time = {
      metric: 'warm-operation',
      value: 100000,
      unit: 'us',
      basis: 'measured' as const,
      evidence: [
        { kind: 'benchmark' as const, ref: 'Synthetic warm-operation observation: 100 ms.' },
      ],
    };
    d.options[0]!.measurements = [memory, time];
    d.options[1]!.measurements = [{ ...memory, value: 65537 }, time];
    d.options[2]!.measurements = [memory, { ...time, value: 150000, basis: 'estimate' }];
    d.options[3]!.measurements = [memory, { ...time, metric: 'cold-operation' }];
    const g = graph([d], {
      priorities: [
        {
          axis: 'working-memory',
          label: 'Working memory',
          category: 'resource-footprint',
          weight: 1,
        },
        { axis: 'response-time', label: 'Response time', category: 'performance', weight: 1 },
      ],
      budgets: [
        {
          ...budget,
          id: 'memory',
          axis: 'working-memory',
          decision: 'worker',
          metric: 'buffer-reserve',
          value: 64,
          unit: 'KiB',
        },
        {
          ...budget,
          id: 'time',
          axis: 'response-time',
          decision: 'worker',
          metric: 'warm-operation',
          value: 100,
          unit: 'ms',
        },
      ],
    });
    expect(validateGraph(g).ok).toBe(true);
    expect(d.options.map((o) => checkOptionBudgets(g, d.id, o).map((c) => c.status))).toEqual([
      ['within', 'within'],
      ['exceeded', 'within'],
      ['within', 'unknown'],
      ['within', 'unknown'],
    ]);
    expect(enumerateUniverses(indexGraph(g)).universes.map((u) => u.choices.worker)).toEqual([
      'boundary',
      'estimated',
      'other-condition',
    ]);
    // Categories organize preferences; they neither supply nor restrict physical units.
    g.priorities[0]!.category = 'risk';
    expect(validateGraph(g).ok).toBe(true);
    expect(checkOptionBudgets(g, d.id, d.options[0]!).map((c) => c.status)).toEqual([
      'within',
      'within',
    ]);
  });

  it.each([
    ['<=', 0.999, 'within'],
    ['<=', 1, 'within'],
    ['<=', 1.001, 'exceeded'],
    ['>=', 0.999, 'exceeded'],
    ['>=', 1, 'within'],
    ['>=', 1.001, 'within'],
  ] as const)('uses inclusive %s boundaries at %s', (operator, value, status) => {
    const g = fixture([measured(value), measured(1)], { ...budget, operator });
    expect(checkOptionBudgets(g, 'd', g.decisions[0]!.options[0]!)[0]?.status).toBe(status);
  });

  it('does not hide a known excess behind a numerical tolerance', () => {
    const g = fixture([measured(1 + Number.EPSILON), measured(1)]);
    expect(checkOptionBudgets(g, 'd', g.decisions[0]!.options[0]!)[0]?.status).toBe('exceeded');
  });

  it.each([
    [1001, 'us', 1.001, 'ms'],
    [1001, 'ns', 1.001, 'us'],
    [1001, 'ms', 1.001, 's'],
    [1001, 'uA', 1.001, 'mA'],
    [1001, 'mA', 1.001, 'A'],
    [1001, 'uW', 1.001, 'mW'],
    [1001, 'mW', 1.001, 'W'],
    [1001, 'B', 1.001, 'kB'],
    [1001, 'kB', 1.001, 'MB'],
    [128, 'B', 0.125, 'KiB'],
    [128, 'KiB', 0.125, 'MiB'],
    [1024, 'kB', 0.9765625, 'MiB'],
    [1e-7, 's', 100, 'ns'],
    [1e21, 'ns', 1e12, 's'],
    [0, 'us', 0, 'ms'],
    [-1001, 'us', -1.001, 'ms'],
  ] as const)('preserves unit-defined equality: %s %s = %s %s', (a, aUnit, b, bUnit) => {
    for (const [value, unit, limit, limitUnit] of [
      [a, aUnit, b, bUnit],
      [b, bUnit, a, aUnit],
    ] as const) {
      for (const operator of ['<=', '>='] as const) {
        for (const basis of ['measured', 'documented'] as const) {
          const g = fixture([measured(value, unit, basis)], {
            ...budget,
            operator,
            value: limit,
            unit: limitUnit,
          });
          expect(checkOptionBudgets(g, 'd', g.decisions[0]!.options[0]!)[0]?.status).toBe('within');
          const index = indexGraph(g);
          expect(index.options.get('o0')?.status).toBe('candidate');
          expect(enumerateUniverses(index).universes).toEqual([{ choices: { d: 'o0' } }]);
          expect(universeBudgetChecks(index, { choices: { d: 'o0' } })[0]?.status).toBe('within');
        }
      }
    }
  });

  it.each([
    ['<=', 1001.0000000000001, 'us', 1.001, 'ms'],
    ['>=', 1000.9999999999999, 'us', 1.001, 'ms'],
    ['<=', 1.0010000000000001, 'ms', 1001, 'us'],
    ['>=', 1.0009999999999997, 'ms', 1001, 'us'],
    ['>=', 0.9999999999999999, 'ms', 1, 'ms'],
  ] as const)('rejects a genuine %s excess at %s %s', (operator, value, unit, limit, limitUnit) => {
    const g = fixture([measured(value, unit)], {
      ...budget,
      operator,
      value: limit,
      unit: limitUnit,
    });
    expect(checkOptionBudgets(g, 'd', g.decisions[0]!.options[0]!)[0]?.status).toBe('exceeded');
    expect(indexGraph(g).options.get('o0')?.status).toBe('pruned');
  });

  it('converts compatible units and preserves binary versus decimal memory meanings', () => {
    expect(convertBudgetUnit(1000, 'us', 'ms')).toBe(1);
    expect(convertBudgetUnit(1, 'KiB', 'B')).toBe(1024);
    expect(convertBudgetUnit(1, 'kB', 'B')).toBe(1000);
    expect(convertBudgetUnit(0.5, 'mA', 'uA')).toBe(500);
    const g = fixture([measured(1000, 'us'), measured(1001, 'us')]);
    expect(indexGraph(g).options.get('o0')?.status).toBe('candidate');
    expect(indexGraph(g).options.get('o1')?.status).toBe('pruned');
  });

  it.each([
    undefined,
    measured(0, 'W'),
    measured(0, 'ticks'),
    measured(0, 'ms', 'estimate'),
    measured(100, 'ms', 'estimate'),
  ])('never treats absent, incompatible or estimated data as compliance: %j', (value) => {
    const g = fixture([value, measured(1)]);
    expect(checkOptionBudgets(g, 'd', g.decisions[0]!.options[0]!)[0]).toMatchObject({
      status: 'unknown',
    });
    const index = indexGraph(g);
    expect(index.options.get('o0')?.status).toBe('candidate');
    expect(universeBudgetChecks(index, { choices: { d: 'o0' } })[0]?.status).toBe('unknown');
    expect(checkUniverse(index, { choices: { d: 'o0' } }).consistent).toBe(true);
    expect(validateGraph(g).warnings[0]?.message).toMatch(/unknown|unverified/);
  });

  it('never compares an unsupported unit even to itself', () => {
    expect(convertBudgetUnit(1, 'ticks', 'ticks')).toBeUndefined();
    expect(convertBudgetUnit(1, 'mA', 'mW')).toBeUndefined();
    expect(convertBudgetUnit(1, 'USD', 'USD/month')).toBeUndefined();
    expect(convertBudgetUnit(Number.MAX_VALUE, 's', 'ns')).toBeUndefined();
    expect(convertBudgetUnit(Number.MIN_VALUE, 'ns', 's')).toBeUndefined();
  });

  it('prunes before enumeration, solving, ranking and dominance, with visible reasons', () => {
    const g = fixture([measured(2), measured(1)]);
    const original = structuredClone(g);
    const index = indexGraph(g);
    expect(index.options.get('o0')).toMatchObject({
      status: 'pruned',
      statusReason: expect.stringContaining('2 ms violates this budget (above maximum)'),
    });
    expect(enumerateUniverses(index).universes).toEqual([{ choices: { d: 'o1' } }]);
    const ranking = rankUniverses(index);
    expect(ranking).toMatchObject({ total: 1, truncated: false, approximate: false });
    expect(ranking.universes[0]?.universe.choices.d).toBe('o1');
    expect(checkUniverse(index, { choices: { d: 'o0' } })).toMatchObject({
      consistent: false,
      invalid: ['d'],
    });
    expect(solveUniverse(index, { picks: { d: 'o0' } })).toMatchObject({
      consistent: true,
      ignoredPicks: ['d'],
      universe: { choices: { d: 'o1' } },
    });
    expect(computeDominance(g)).toEqual([]);
    expect(g).toEqual(original);
    expect(validateGraph(g).warnings).toContainEqual(
      expect.objectContaining({ message: expect.stringContaining('Pruned by budget:') }),
    );
    // Re-evaluation of the authored graph restores the option when the limit changes.
    expect(indexGraph({ ...g, budgets: [{ ...budget, value: 2 }] }).options.get('o0')?.status).toBe(
      'candidate',
    );
  });

  it('uses below-minimum wording for lower-bound failures', () => {
    const g = fixture([measured(0.5), measured(1)], { ...budget, operator: '>=' });
    expect(indexGraph(g).options.get('o0')?.statusReason).toContain('below minimum');
  });

  it('scopes metrics to the named decision and leaves inactive decisions out of universe checks', () => {
    const g = fixture([measured(2), measured(1)]);
    const other = decision('other', ['large', 'small']);
    other.options[0]!.measurements = [measured(1000)];
    g.decisions.push(other);
    expect(indexGraph(g).options.get('large')?.status).toBe('candidate');
    expect(
      universeBudgetChecks(indexGraph(g), { choices: { d: 'large', other: 'small' } })[0]?.status,
    ).toBe('unknown');
    g.decisions[0]!.appliesWhen = ['small'];
    const index = indexGraph(g);
    expect(universeBudgetChecks(index, { choices: { other: 'large' } })).toEqual([]);
    expect(universeBudgetChecks(index, { choices: { other: 'small' } })[0]?.status).toBe('unknown');
    expect(solveUniverse(index, { picks: { other: 'small' } }).universe.choices.d).toBe('o1');
  });

  it('keeps constraints consistent when their target is budget-pruned', () => {
    const g = fixture([measured(2), measured(1)]);
    g.decisions.push(decision('other', ['requires-slow', 'independent']));
    g.constraints = [
      {
        kind: 'requires',
        from: 'requires-slow',
        to: ['o0'],
        reason: 'Needs the infeasible option.',
      },
    ];
    const index = indexGraph(g);
    expect(enumerateUniverses(index).universes).toEqual([
      { choices: { d: 'o1', other: 'independent' } },
    ]);
    expect(solveUniverse(index).consistent).toBe(true);
    expect(solveUniverse(index, { picks: { other: 'requires-slow' } }).consistent).toBe(false);
  });

  it('reports no consistent universe if every option is pruned', () => {
    const index = indexGraph(fixture([measured(2), measured(3)]));
    expect(enumerateUniverses(index).universes).toEqual([]);
    expect(rankUniverses(index).total).toBe(0);
    expect(solveUniverse(index).consistent).toBe(false);
  });

  it('applies pruning to the bounded top-universe search as well as enumeration', () => {
    const g = fixture([measured(2), measured(1)]);
    for (let i = 0; i < 8; i++)
      g.decisions.push(
        decision(
          `wide${i}`,
          [0, 1, 2, 3].map((j) => ({ id: `wide${i}-${j}`, scores: { speed: 2 - j } })),
        ),
      );
    const ranking = rankUniverses(indexGraph(g));
    expect(ranking.truncated).toBe(true);
    expect(ranking.approximate).toBe(false);
    expect(ranking.universes).toHaveLength(300);
    expect(ranking.universes.every((u) => u.universe.choices.d === 'o1')).toBe(true);
  });
});

describe('budget validation', () => {
  it('rejects invalid references, units and duplicate identifiers', () => {
    const g = fixture([measured(1), measured(2)]);
    for (const invalid of [
      { ...budget, axis: 'unknown' },
      { ...budget, decision: 'unknown' },
      { ...budget, unit: 'ticks' },
      { ...budget, value: Infinity },
      { ...budget, unit: '' },
    ]) {
      expect(validateGraph({ ...g, budgets: [invalid] }).ok).toBe(false);
    }
    expect(validateGraph({ ...g, budgets: [budget, budget] }).ok).toBe(false);
    g.decisions[0]!.options[0]!.measurements = [measured(1), measured(2)];
    expect(validateGraph(g).ok).toBe(false);
  });

  it('requires finite quantities, explicit units and evidence appropriate to claimed certainty', () => {
    for (const invalid of [
      { ...measured(1), unit: undefined },
      { ...measured(1), value: NaN },
      { ...measured(1), evidence: [{ kind: 'reasoning', ref: 'Guess' }] },
      { ...measured(1, 'ms', 'documented'), evidence: [{ kind: 'reasoning', ref: 'Guess' }] },
    ]) {
      const g = fixture([measured(1), measured(2)]);
      const raw = {
        ...g,
        decisions: [
          {
            ...g.decisions[0],
            options: [
              { ...g.decisions[0]!.options[0], measurements: [invalid] },
              g.decisions[0]!.options[1],
            ],
          },
        ],
      };
      expect(validateGraph(raw).ok).toBe(false);
    }
  });
});
