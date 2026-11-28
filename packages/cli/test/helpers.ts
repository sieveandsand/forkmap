import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { decode } from '@toon-format/toon';
import type { Io } from '../src/io.js';
import { run, type RunOptions } from '../src/program.js';

export const examples = join(import.meta.dirname, '..', '..', '..', 'examples');
export const keyless = join(examples, 's32k344-keyless-entry.forkmap.json');
export const caiman = join(examples, 'caiman-growing-boards.forkmap.json');

export interface Captured extends Io {
  stdout: string[];
  stderr: string[];
}

export function capture(): Captured {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return { stdout, stderr, out: (t) => stdout.push(t), err: (t) => stderr.push(t) };
}

export interface Result {
  code: number;
  /** Everything written to stdout. */
  text: string;
  stderr: string;
  /** stdout decoded as TOON. */
  toon: () => Record<string, unknown>;
}

/** Stands in for the user's home so displayed paths do not depend on the machine. */
export const HOME = '/forkmap-test-home';

/** Run `forkmap <args>` in-process; `bin` is the executable path the process reports. */
export async function forkmap(
  args: string[],
  { bin = 'forkmap', homeDir = HOME, ...options }: RunOptions & { bin?: string } = {},
): Promise<Result> {
  const io = capture();
  const code = await run(['node', bin, ...args], io, { homeDir, ...options });
  const text = io.stdout.join('\n');
  return {
    code,
    text,
    stderr: io.stderr.join('\n'),
    toon: () => decode(text) as Record<string, unknown>,
  };
}

export function tempDir(): string {
  return realpathSync(mkdtempSync(join(tmpdir(), 'forkmap-cli-')));
}

/** `count` decisions of four options; eight give 65,536 universes, past the enumeration limit. */
export function wideGraph(count = 8, constraints: unknown[] = []) {
  const scores = [2, 1, -1, -2];
  const tradeoff = (axis: string, score: number) => ({
    axis,
    score,
    claim: 'c',
    evidence: [{ kind: 'reasoning', ref: 'r' }],
  });
  return {
    schema: 'forkmap.graph/v3',
    id: 'wide',
    title: 'Wide',
    feature: { request: 'Rank more universes than can be enumerated.' },
    priorities: [
      { axis: 'speed', category: 'performance', label: 'Speed', weight: 2 },
      { axis: 'safety', category: 'correctness', label: 'Safety', weight: 1 },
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
