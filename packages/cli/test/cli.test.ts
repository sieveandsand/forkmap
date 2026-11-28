import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forkmap, keyless, tempDir, wideGraph } from './helpers.js';

describe('forkmap validate', () => {
  it('reports a valid example graph with its counts', async () => {
    const result = await forkmap(['validate', keyless]);
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    const output = result.toon();
    expect(output.validation).toMatchObject({
      status: 'valid',
      errors: 0,
      warnings: 4,
      decisions: 12,
      options: 28,
      // 4,560 original coherent paths, with one of three independent buffer choices removed.
      universes: 3040,
    });
    expect(output.help).toEqual([
      expect.stringMatching(/^Run `forkmap open \S+keyless-entry\.forkmap\.json`/),
    ]);
  });

  it('exposes budget pruning and unverified estimates in TOON and JSON output', async () => {
    const result = await forkmap(['validate', keyless]);
    const warnings = result.toon().warnings as { path: string; message: string }[];
    expect(warnings.map((w) => w.message)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Pruned by budget: Event-buffer RAM allocation'),
        expect.stringContaining('estimate 250 uA; compliance unverified'),
      ]),
    );

    const json = await forkmap(['validate', '--json', keyless]);
    expect(json.code).toBe(0);
    const parsed = JSON.parse(json.text) as {
      ok: boolean;
      warnings: { message: string }[];
      stats: { universes: number };
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.warnings.filter((w) => w.message.startsWith('Pruned by budget:'))).toHaveLength(
      1,
    );
    expect(parsed.warnings.filter((w) => w.message.includes('compliance unverified'))).toHaveLength(
      3,
    );
    expect(parsed.stats.universes).toBe(3040);
  });

  it('keeps the JSON result shape', async () => {
    const parsed = JSON.parse((await forkmap(['validate', keyless, '--json'])).text) as object;
    expect(Object.keys(parsed)).toEqual(['ok', 'file', 'errors', 'warnings', 'stats']);
    expect(parsed).toMatchObject({ file: keyless, errors: [] });
    expect(Object.keys((parsed as { stats: object }).stats)).toEqual([
      'decisions',
      'options',
      'universes',
      'universesTruncated',
      'rankedUniverses',
      'rankingApproximate',
      'contenders',
    ]);
  });

  it('marks the universe count as a lower bound and contenders as among the top', async () => {
    const file = join(tempDir(), 'wide.json');
    writeFileSync(file, JSON.stringify(wideGraph()));
    // Every option trades speed for safety one for one, so no universe beats another on both.
    const result = await forkmap(['validate', file]);
    expect(result.code).toBe(0);
    expect(result.toon().validation).toMatchObject({
      decisions: 8,
      options: 32,
      universes: '20000+',
      contenders: '300 among the top 300',
    });

    const json = JSON.parse((await forkmap(['validate', '--json', file])).text) as {
      stats: Record<string, unknown>;
    };
    expect(json.stats).toMatchObject({
      universes: 20_000,
      universesTruncated: true,
      rankedUniverses: 300,
      rankingApproximate: false,
      contenders: 300,
    });
  });

  it('labels the ranking approximate when the search budget runs out', async () => {
    // o0 of d0–d3 requires o3 of either of the two decisions 14 and 15 places later, which the
    // search cannot rule out early.
    const constraints = Array.from({ length: 4 }, (_, d) => ({
      kind: 'requires',
      from: `d${d}-o0`,
      to: [`d${d + 14}-o3`, `d${d + 15}-o3`],
      reason: 'Needs a slower decision downstream.',
    }));
    const file = join(tempDir(), 'constrained.json');
    writeFileSync(file, JSON.stringify(wideGraph(20, constraints)));
    const result = await forkmap(['validate', file]);
    expect(result.code).toBe(0);
    expect(result.toon().validation).toMatchObject({
      decisions: 20,
      options: 80,
      universes: '20000+',
      contenders: expect.stringMatching(/^\d+ among an approximate top \d+$/),
    });

    const json = JSON.parse((await forkmap(['validate', '--json', file])).text) as {
      stats: Record<string, unknown>;
    };
    expect(json.stats).toMatchObject({ universesTruncated: true, rankingApproximate: true });
  });

  it('reports an invalid graph on stdout with exit code 1', async () => {
    const file = join(tempDir(), 'bad.json');
    writeFileSync(file, JSON.stringify({ schema: 'forkmap.graph/v3', id: 'x' }));
    const result = await forkmap(['validate', file]);
    expect(result.code).toBe(1);
    expect(result.stderr).toBe('');
    const output = result.toon();
    expect(output.validation).toMatchObject({ status: 'invalid', warnings: 0 });
    expect(output.errors).toEqual(
      expect.arrayContaining([{ path: 'title', message: 'is required (expected string)' }]),
    );
    expect(output.help).toEqual([expect.stringMatching(/^Fix the errors above, then rerun/)]);
  });

  it('caps long issue lists and lifts the cap with --full', async () => {
    const graph = wideGraph(60) as { decisions: { options: { fidelity: string }[] }[] };
    for (const decision of graph.decisions) decision.options[0]!.fidelity = 'L9';
    const file = join(tempDir(), 'many-errors.json');
    writeFileSync(file, JSON.stringify(graph));

    const capped = (await forkmap(['validate', file])).toon();
    expect(capped.validation).toMatchObject({ status: 'invalid', errors: 60 });
    expect(capped.errors).toHaveLength(50);
    expect(capped.help).toContain(`Run \`forkmap validate ${file} --full\` to list all 60 errors`);

    const full = (await forkmap(['validate', file, '--full'])).toon();
    expect(full.errors).toHaveLength(60);
    expect(full.help).not.toEqual(expect.arrayContaining([expect.stringContaining('--full')]));
  });

  it('points at the graph list when the file is missing, in TOON and JSON', async () => {
    const missing = join(tempDir(), 'missing.json');
    const result = await forkmap(['validate', missing]);
    expect(result.code).toBe(1);
    expect(result.toon()).toMatchObject({
      errors: [{ path: '(file)', message: 'Cannot read file: no such file' }],
      help: ['Run `forkmap` to list the graph files in the enclosing git repository'],
    });

    const json = await forkmap(['validate', '--json', missing]);
    expect(json.code).toBe(1);
    const parsed = JSON.parse(json.text) as { ok: boolean; errors: { message: string }[] };
    expect(parsed.ok).toBe(false);
    expect(parsed.errors[0]?.message).toBe('Cannot read file: no such file');
  });

  describe.skipIf(process.platform === 'win32')('suggested graph paths', () => {
    /** Validate `dir/name` and return the path the `open` suggestion passes to the shell. */
    async function suggestion(dir: string, name: string, { underHome = false } = {}) {
      const homeDir = tempDir();
      const cwd = tempDir();
      const file = join(underHome ? homeDir : cwd, dir, name);
      mkdirSync(join(underHome ? homeDir : cwd, dir));
      writeFileSync(file, JSON.stringify(wideGraph(2)));
      const result = await forkmap(['validate', file], { cwd, homeDir });
      expect(result.code).toBe(0);
      const [help] = result.toon().help as string[];
      const arg = help?.match(/^Run `forkmap open (.+)` to explore it/)?.[1] ?? '';
      const expanded = execFileSync('/bin/sh', ['-c', `printf '%s' ${arg}`], {
        cwd,
        env: { HOME: homeDir },
        encoding: 'utf8',
      });
      return { arg, expanded: resolve(cwd, expanded), file };
    }

    it('keep `~/` expandable when the rest needs quoting', async () => {
      const { arg, expanded, file } = await suggestion('My Graphs', "Bob's.forkmap.json", {
        underHome: true,
      });
      expect(arg).toMatch(/^~\//);
      expect(expanded).toBe(file);
    });

    it('quote a path with a space', async () => {
      const { arg, expanded, file } = await suggestion('My Graphs', 'g.forkmap.json');
      expect(arg).not.toBe('My Graphs/g.forkmap.json');
      expect(expanded).toBe(file);
    });

    it('leave a non-ASCII path unquoted', async () => {
      const { arg, expanded, file } = await suggestion('Développement', '项目.forkmap.json');
      expect(arg).toBe('Développement/项目.forkmap.json');
      expect(expanded).toBe(file);
    });
  });

  it('resolves relative paths from the working directory and shows them relative', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'g.forkmap.json'), JSON.stringify(wideGraph(2)));
    const result = await forkmap(['validate', 'g.forkmap.json'], { cwd: dir });
    expect(result.code).toBe(0);
    expect(result.toon().validation).toMatchObject({ file: 'g.forkmap.json', status: 'valid' });
  });
});
