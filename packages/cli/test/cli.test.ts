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
      ['node', 'forkmap', 'validate', join(examples, 'realtime-sync.forkmap.json')],
      io,
    );
    expect(code).toBe(0);
    expect(io.stdout.join('\n')).toMatch(
      /12 decisions · 41 options · [\d,]+ universes · \d+ contenders/,
    );
  });

  it('fails with readable errors for an invalid graph', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'forkmap-cli-'));
    const file = join(dir, 'bad.json');
    writeFileSync(file, JSON.stringify({ schema: 'forkmap.graph/v1', id: 'x' }));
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
