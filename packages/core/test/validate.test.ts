import { describe, expect, it } from 'vitest';
import { parseGraphJson, validateGraph } from '../src/index.js';
import { decision, graph } from './helpers.js';

function errorsOf(input: unknown) {
  const result = validateGraph(input);
  if (result.ok) throw new Error('expected the graph to be invalid');
  return result.errors.map((issue) => `${issue.path}: ${issue.message}`);
}

describe('validateGraph', () => {
  it('accepts a minimal graph', () => {
    const result = validateGraph(graph([decision('d1', ['a', 'b'])]));
    expect(result.ok).toBe(true);
  });

  it('rejects a wrong schema literal with the expected value', () => {
    const errors = errorsOf({ ...graph([decision('d1', ['a', 'b'])]), schema: 'forkmap.graph/v0' });
    expect(errors).toEqual(['schema: expected "forkmap.graph/v3"']);
  });

  it('reports missing fields as required and names array items by id', () => {
    const input = graph([decision('d1', ['a', 'b'])]) as unknown as Record<string, unknown>;
    const decisions = input.decisions as Record<string, unknown>[];
    delete (decisions[0] as Record<string, unknown>).question;
    expect(errorsOf(input)).toEqual(['decisions["d1"].question: is required (expected string)']);
  });

  it('rejects unknown fields so typos surface', () => {
    const input = graph([decision('d1', ['a', 'b'])]);
    const errors = errorsOf({ ...input, decisons: [] });
    expect(errors).toEqual(['(root): unknown field "decisons"']);
  });

  it('lists the allowed values for an unknown enum value', () => {
    const g = graph([decision('d1', ['a', 'b'])]);
    const errors = errorsOf({ ...g, decisions: [{ ...g.decisions[0], impact: 'huge' }] });
    expect(errors).toEqual(['decisions["d1"].impact: must be one of "low", "medium" or "high"']);
  });

  it('accepts structured reasoning details and rejects empty explanations', () => {
    const g = graph([decision('d1', [{ id: 'a', scores: { speed: 1 } }, 'b'])]);
    const evidence = g.decisions[0]!.options[0]!.tradeoffs[0]!.evidence[0]!;
    evidence.detail = {
      summary: 'The choice follows from the ordering guarantee.',
      steps: ['The transport preserves order.', 'Consumers therefore need no reorder buffer.'],
      assumptions: ['A single producer owns the stream.'],
      limitations: ['Multiple producers need a separate sequencing policy.'],
    };
    expect(validateGraph(g).ok).toBe(true);
    evidence.detail.steps = [];
    expect(errorsOf(g)).toEqual([
      'decisions["d1"].options["a"].tradeoffs[0].evidence[0].detail.steps: detailed reasoning needs at least one step',
    ]);
  });

  it('rejects out-of-range scores', () => {
    const g = graph([decision('d1', [{ id: 'a', scores: { speed: 3 } }, 'b'])]);
    const errors = errorsOf(g);
    expect(errors[0]).toMatch(/^decisions\["d1"\]\.options\["a"\]\.tradeoffs\[0\]\.score: /);
  });

  it('requires a reason for pruned and dominated options', () => {
    const g = graph([decision('d1', [{ id: 'a', status: 'pruned', statusReason: '' }, 'b'])]);
    expect(errorsOf(g)).toEqual([
      'decisions["d1"].options["a"].statusReason: is required when status is "pruned"',
    ]);
  });

  it('rejects tradeoffs on unknown axes', () => {
    const g = graph([decision('d1', [{ id: 'a', scores: { speeed: 1 } }, 'b'])]);
    expect(errorsOf(g)).toEqual([
      'decisions["d1"].options["a"].tradeoffs[0].axis: "speeed" is not a priority axis (known: speed, safety)',
    ]);
  });

  it('rejects duplicate ids across decisions and options', () => {
    const g = graph([decision('d1', ['a', 'b']), decision('d2', ['a', 'c'])]);
    expect(errorsOf(g)).toEqual([
      'decisions["d2"].options["a"].id: id "a" is already used by option "a"',
    ]);
  });

  it('requires conditional decisions to depend on one other decision', () => {
    const g = graph([
      decision('d1', ['a', 'b']),
      decision('d2', ['c', 'd']),
      decision('d3', ['e', 'f'], ['a', 'c']),
    ]);
    expect(errorsOf(g)).toEqual([
      'decisions["d3"].appliesWhen: all options must belong to one decision (found "d1", "d2")',
    ]);
  });

  it('detects cycles between conditional decisions', () => {
    const g = graph([decision('d1', ['a', 'b'], ['c']), decision('d2', ['c', 'd'], ['a'])]);
    const errors = errorsOf(g);
    expect(errors).toContain(
      'decisions["d1"].appliesWhen: conditional decisions form a cycle: d1 → d2 → d1',
    );
  });

  it('reports a cycle once per member and stops for decisions that hang off it', () => {
    // t depends on b; b and c depend on each other. Walking up from t never returns to t.
    const g = graph([
      decision('t', ['t1', 't2'], ['b1']),
      decision('b', ['b1', 'b2'], ['c1']),
      decision('c', ['c1', 'c2'], ['b2']),
    ]);
    expect(errorsOf(g)).toEqual([
      'decisions["b"].appliesWhen: conditional decisions form a cycle: b → c → b',
      'decisions["c"].appliesWhen: conditional decisions form a cycle: c → b → c',
    ]);
  });

  it('validates constraint references', () => {
    const g = graph([decision('d1', ['a', 'b']), decision('d2', ['c', 'd'])], {
      constraints: [
        { kind: 'requires', from: 'd1', to: ['c'], reason: 'r' },
        { kind: 'excludes', from: 'a', to: ['b', 'zz'], reason: 'r' },
      ],
    });
    expect(errorsOf(g)).toEqual([
      'constraints[0].from: "d1" is a decision; constraints connect options',
      'constraints[1].to[0]: "b" is in the same decision as "a"; options of one decision already exclude each other',
      'constraints[1].to[1]: "zz" is not an option id',
    ]);
  });

  it('allows at most one chosen option per decision', () => {
    const g = graph([
      decision('d1', [
        { id: 'a', status: 'chosen' },
        { id: 'b', status: 'chosen' },
      ]),
    ]);
    expect(errorsOf(g)).toEqual([
      'decisions["d1"]: has 2 chosen options; at most one can be chosen',
    ]);
  });

  it('warns about candidates that another option beats on every axis', () => {
    const g = graph([
      decision('d1', [
        { id: 'a', scores: { speed: 2, safety: 1 } },
        { id: 'b', scores: { speed: 1, safety: 1 } },
      ]),
    ]);
    const result = validateGraph(g);
    expect(result.ok).toBe(true);
    expect(result.warnings.map((w) => w.message)).toEqual([
      'scores no better than "a" on every axis; consider marking it dominated',
    ]);
  });
});

describe('parseGraphJson', () => {
  it('reports JSON syntax errors as issues instead of throwing', () => {
    const result = parseGraphJson('{ "schema": ');
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]?.path).toBe('(file)');
      expect(result.errors[0]?.message).toMatch(/^Not valid JSON: /);
    }
  });
});
