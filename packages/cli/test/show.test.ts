import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { caiman, forkmap, keyless, tempDir, wideGraph } from './helpers.js';

interface DecisionRow {
  id: string;
  title: string;
  options: number;
  recommended: string;
  [field: string]: unknown;
}

describe('forkmap show', () => {
  it('summarizes the graph, its priorities, decisions and recommended universe', async () => {
    const result = await forkmap(['show', caiman]);
    expect(result.code).toBe(0);
    const output = result.toon();
    expect(Object.keys(output)).toEqual([
      'graph',
      'priorities',
      'decisions',
      'recommended',
      'help',
    ]);
    expect(output.graph).toMatchObject({
      id: 'caiman-growing-boards',
      title: 'Caiman · Growing boards',
      status: 'valid',
      warnings: 0,
      decisions: 4,
      options: 15,
      universes: 45,
    });
    expect(output.priorities).toContainEqual({
      axis: 'agent-safety',
      label: expect.any(String),
      category: 'correctness',
      weight: 5,
    });
    const decisions = output.decisions as DecisionRow[];
    expect(decisions.map((d) => d.id)).toEqual([
      'd1-pins',
      'd2-empty',
      'd3-coverage',
      'd4-revisions',
    ]);
    // Default rows stay at four fields.
    for (const row of decisions)
      expect(Object.keys(row)).toEqual(['id', 'title', 'options', 'recommended']);
    expect(decisions[0]).toMatchObject({ options: 4, recommended: expect.stringMatching(/^d1-/) });
    expect(output.recommended).toMatchObject({
      rank: expect.any(Number),
      contender: expect.any(Boolean),
      score: expect.any(Number),
      consistent: true,
    });
    // Nothing was cut and there are no warnings, so only the viewer is suggested.
    expect(output.help).toEqual([
      `Run \`forkmap open ${caiman}\` to explore and compare universes in the browser viewer`,
    ]);
  });

  it('matches the recommended universe the viewer highlights', async () => {
    const graph = JSON.parse(readFileSync(keyless, 'utf8')) as {
      decisions: { id: string; options: { id: string; status: string }[] }[];
    };
    const decisions = (await forkmap(['show', keyless])).toon().decisions as DecisionRow[];
    for (const row of decisions) {
      const authored = graph.decisions.find((d) => d.id === row.id);
      const picked = authored?.options.find((o) => o.id === row.recommended);
      expect(picked?.status).not.toBe('pruned');
    }
  });

  it('cuts long text with its size and gives the full text with --full', async () => {
    const graph = JSON.parse(readFileSync(keyless, 'utf8')) as { feature: { context: string } };
    const cut = (await forkmap(['show', keyless])).toon();
    const context = (cut.graph as { context: string }).context;
    expect(context).toMatch(/\.\.\. \(truncated, 524 chars total\)$/);
    expect(context.startsWith(graph.feature.context.slice(0, 400))).toBe(true);
    expect(cut.help).toEqual([
      `Run \`forkmap show ${keyless} --full\` for the complete text`,
      `Run \`forkmap validate ${keyless}\` to list the 4 warnings`,
      `Run \`forkmap open ${keyless}\` to explore and compare universes in the browser viewer`,
    ]);

    const full = (await forkmap(['show', keyless, '--full'])).toon();
    expect((full.graph as { context: string }).context).toBe(graph.feature.context);
    expect(full.help).not.toEqual(expect.arrayContaining([expect.stringContaining('--full')]));
  });

  it('adds decision fields on request and marks decisions outside the universe', async () => {
    const result = await forkmap(['show', keyless, '--fields', 'appliesWhen,impact']);
    expect(result.code).toBe(0);
    const decisions = result.toon().decisions as DecisionRow[];
    expect(Object.keys(decisions[0]!)).toEqual([
      'id',
      'title',
      'options',
      'recommended',
      'appliesWhen',
      'impact',
    ]);
    expect(decisions.find((d) => d.id === 'access')).toMatchObject({
      appliesWhen: null,
      impact: 'high',
    });
    const conditional = decisions.filter((d) => d.appliesWhen !== null);
    expect(conditional.map((d) => d.id)).toEqual(['lf-policy', 'anchor-topology']);
    const access = decisions.find((d) => d.id === 'access')?.recommended as string;
    for (const decision of conditional) {
      const applies = (decision.appliesWhen as string).split(' or ').includes(access);
      expect(decision.recommended === 'inactive').toBe(!applies);
    }
  });

  it('marks partial counts on graphs too wide to enumerate', async () => {
    const file = join(tempDir(), 'wide.forkmap.json');
    writeFileSync(file, JSON.stringify(wideGraph()));
    const output = (await forkmap(['show', file])).toon();
    expect(output.graph).toMatchObject({
      universes: '20000+',
      contenders: '300 among the top 300',
    });
    expect(output.recommended).toMatchObject({ rank: expect.any(Number), consistent: true });
  });

  it('lists the errors of an invalid graph with exit code 1', async () => {
    const file = join(tempDir(), 'bad.forkmap.json');
    writeFileSync(file, JSON.stringify({ schema: 'forkmap.graph/v2', id: 'x' }));
    const result = await forkmap(['show', file]);
    expect(result.code).toBe(1);
    const output = result.toon();
    expect(output.graph).toMatchObject({ status: 'invalid', warnings: 0 });
    expect(output.errors).toContainEqual({
      path: 'schema',
      message: 'expected "forkmap.graph/v3"',
    });
    expect(output.help).toEqual([`Fix the errors above, then run \`forkmap validate ${file}\``]);
  });

  it('points a missing file at the graph list', async () => {
    const result = await forkmap(['show', 'nope.forkmap.json'], { cwd: tempDir() });
    expect(result.code).toBe(1);
    expect(result.toon()).toMatchObject({
      graph: { file: 'nope.forkmap.json', status: 'invalid', errors: 1 },
      help: ['Run `forkmap` to list the graph files under the current directory'],
    });
  });

  it.each([
    ['bogus', 'Unknown decision field for --fields: bogus'],
    ['impact,nope,zip', 'Unknown decision fields for --fields: nope, zip'],
    [',', '--fields needs at least one of impact, reversibility'],
  ])('rejects --fields %s', async (fields, message) => {
    const result = await forkmap(['show', caiman, '--fields', fields]);
    expect(result.code).toBe(2);
    expect(result.toon().error).toMatch(new RegExp(`^${message}`));
  });

  it('quotes paths with spaces in its suggestions', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'my graph.forkmap.json'), readFileSync(caiman));
    const output = (await forkmap(['show', 'my graph.forkmap.json'], { cwd: dir })).toon();
    expect(output.help).toEqual([
      "Run `forkmap open 'my graph.forkmap.json'` to explore and compare universes in the browser viewer",
    ]);
  });
});
