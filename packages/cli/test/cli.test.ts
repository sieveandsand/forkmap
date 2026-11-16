import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { run } from '../src/program.js';
import type { Io } from '../src/io.js';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');

function capture(): Io & { stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return { stdout, stderr, out: (t) => stdout.push(t), err: (t) => stderr.push(t) };
}

describe('forkmap validate', () => {
  it('accepts the example graphs', async () => {
    const io = capture();
    const code = await run(
      ['node', 'forkmap', 'validate', join(examples, 's32k344-keyless-entry.forkmap.json')],
      io,
    );
    expect(code).toBe(0);
    expect(io.stdout.join('\n')).toMatch(
      /12 decisions · 28 options · [\d,]+ universes · \d+ contenders/,
    );
  });

  it('exposes budget pruning and unverified estimates in text and JSON output', async () => {
    const file = join(examples, 's32k344-keyless-entry.forkmap.json');
    const io = capture();
    expect(await run(['node', 'forkmap', 'validate', file], io)).toBe(0);
    expect(io.stdout.join('\n')).toContain('Pruned by budget: Event-buffer RAM allocation');
    expect(io.stdout.join('\n')).toContain('estimate 250 uA; compliance unverified');
    const json = capture();
    expect(await run(['node', 'forkmap', 'validate', '--json', file], json)).toBe(0);
    const result = JSON.parse(json.stdout.join('')) as {
      ok: boolean;
      warnings: { message: string }[];
      stats: { universes: number };
    };
    expect(result.ok).toBe(true);
    expect(result.warnings.filter((w) => w.message.startsWith('Pruned by budget:'))).toHaveLength(
      1,
    );
    expect(result.warnings.filter((w) => w.message.includes('compliance unverified'))).toHaveLength(
      3,
    );
    // 4,560 original coherent paths, with one of three independent buffer choices removed.
    expect(result.stats.universes).toBe(3040);
  });

  it('labels contenders as among the top universes when the count is truncated', async () => {
    const file = join(dir(), 'wide.json');
    writeFileSync(file, JSON.stringify(wideGraph()));
    const io = capture();
    expect(await run(['node', 'forkmap', 'validate', file], io)).toBe(0);
    // Every option trades speed for safety one for one, so no universe beats another on both.
    expect(io.stdout.join('\n')).toContain(
      '8 decisions · 32 options · 20,000+ universes · 300 contenders among the top 300',
    );

    const json = capture();
    expect(await run(['node', 'forkmap', 'validate', '--json', file], json)).toBe(0);
    const result = JSON.parse(json.stdout.join('')) as { stats: Record<string, unknown> };
    expect(result.stats).toMatchObject({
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
    const file = join(dir(), 'constrained.json');
    writeFileSync(file, JSON.stringify(wideGraph(20, constraints)));
    const io = capture();
    expect(await run(['node', 'forkmap', 'validate', file], io)).toBe(0);
    expect(io.stdout.join('\n')).toMatch(
      /20 decisions · 80 options · 20,000\+ universes · \d+ contenders among an approximate top \d+/,
    );

    const json = capture();
    expect(await run(['node', 'forkmap', 'validate', '--json', file], json)).toBe(0);
    const result = JSON.parse(json.stdout.join('')) as { stats: Record<string, unknown> };
    expect(result.stats).toMatchObject({ universesTruncated: true, rankingApproximate: true });
  });

  it('fails with readable errors for an invalid graph', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'forkmap-cli-'));
    const file = join(dir, 'bad.json');
    writeFileSync(file, JSON.stringify({ schema: 'forkmap.graph/v2', id: 'x' }));
    const io = capture();
    const code = await run(['node', 'forkmap', 'validate', file], io);
    expect(code).toBe(1);
    const output = io.stderr.join('\n');
    expect(output).toContain('bad.json is not a valid forkmap graph');
    expect(output).toContain('title: is required');
  });

  it('prints machine-readable results with --json', async () => {
    const io = capture();
    const code = await run(
      ['node', 'forkmap', 'validate', '--json', join(dir(), 'missing.json')],
      io,
    );
    expect(code).toBe(1);
    const result = JSON.parse(io.stdout.join('')) as { ok: boolean; errors: { message: string }[] };
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.message).toBe('Cannot read file: no such file');
  });

  it('shows help for unknown commands', async () => {
    const io = capture();
    const code = await run(['node', 'forkmap', 'explode'], io);
    expect(code).toBe(1);
    expect(io.stderr.join('')).toContain("unknown command 'explode'");
  });
});

function dir() {
  return mkdtempSync(join(tmpdir(), 'forkmap-cli-'));
}

/** `count` decisions of four options; eight give 65,536 universes, past the enumeration limit. */
function wideGraph(count = 8, constraints: unknown[] = []) {
  const scores = [2, 1, -1, -2];
  const tradeoff = (axis: string, score: number) => ({
    axis,
    score,
    claim: 'c',
    evidence: [{ kind: 'reasoning', ref: 'r' }],
  });
  return {
    schema: 'forkmap.graph/v2',
    id: 'wide',
    title: 'Wide',
    feature: { request: 'Rank more universes than can be enumerated.' },
    priorities: [
      { axis: 'speed', category: 'performance', label: 'Speed', weight: 2 },
      { axis: 'safety', category: 'correctness-safety', label: 'Safety', weight: 1 },
    ],
    decisions: Array.from({ length: count }, (_, d) => ({
      id: `d${d}`,
      title: `Decision ${d}`,
      question: `Which ${d}?`,
      whyItMatters: 'It is wide.',
      impact: 'high',
      reversibility: 'hard',
      options: scores.map((score, o) => ({
        id: `d${d}-o${o}`,
        title: `Option ${d}.${o}`,
        summary: 'A tradeoff.',
        fidelity: 'L0',
        status: 'candidate',
        tradeoffs: [tradeoff('speed', score), tradeoff('safety', -score)],
      })),
    })),
    constraints,
  };
}
