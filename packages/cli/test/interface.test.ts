import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SKILL_PATH, skillMarkdown } from '../src/skill.js';
import { forkmap, keyless } from './helpers.js';

/** The published commands, as docs/agent-integration.md documents them. */
const PUBLISHED = [
  {
    name: 'validate',
    usage: 'forkmap validate <graph> [--json] [--full]',
    flags: ['--json', '--full'],
  },
  {
    name: 'open',
    usage: 'forkmap open <graph> [--port <port>] [--no-open] [--no-watch]',
    flags: ['-p, --port <port>', '--no-open', '--no-watch'],
  },
  { name: 'setup', usage: 'forkmap setup hooks', flags: [] },
];

const { version: VERSION } = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
) as { version: string };

describe('help', () => {
  it('lists every command at the top level', async () => {
    const result = await forkmap(['--help']);
    expect(result.code).toBe(0);
    const lines = result.text.split('\n');
    expect(lines[0]).toBe('usage: forkmap [command] [args] [flags]');
    expect(lines[1]).toBe('commands[4]:');
    expect(lines.slice(2, 6).map((line) => line.trim().split(/\s{2,}/)[0])).toEqual([
      '(none)',
      'validate <graph>',
      'open <graph>',
      'setup hooks',
    ]);
    expect((await forkmap(['-h'])).text).toBe(result.text);
  });

  it.each(PUBLISHED.map((command) => [command.name, command] as const))(
    'gives `%s` a concise reference with every flag and examples',
    async (name, { usage, flags }) => {
      const result = await forkmap([name, '--help']);
      expect(result.code).toBe(0);
      expect(result.text.split('\n')[0]).toBe(`usage: ${usage}`);
      expect(result.text).toContain(`\nflags[${flags.length + 1}]:\n`);
      for (const flag of flags) expect(result.text).toContain(`\n  ${flag}: `);
      expect(result.text).toContain('\n  --help: show this help\n');
      expect(result.text).toMatch(/\nexamples\[[1-9]\]:\n {2}forkmap /);
      // Only this command, not the whole manual.
      for (const other of PUBLISHED.filter((c) => c.name !== name)) {
        expect(result.text).not.toContain(other.usage);
      }
      // --help wins over any other argument, even a wrong one.
      expect((await forkmap([name, '--bogus', '-h'])).text).toBe(result.text);
    },
  );
});

describe('version', () => {
  it.each(['-v', '-V', '--version'])('prints the bare version for %s', async (flag) => {
    const result = await forkmap([flag]);
    expect(result.code).toBe(0);
    expect(result.text).toBe(VERSION);
  });
});

describe('entry point', () => {
  afterEach(() => {
    vi.doUnmock('../src/program.js');
    vi.resetModules();
  });

  /** Run the executable's entry module with `args`, recording whether it loads the CLI. */
  async function runBin(args: string[]) {
    const loaded = vi.fn();
    const main = vi.fn(async () => {});
    vi.resetModules();
    vi.doMock('../src/program.js', () => {
      loaded();
      return { main };
    });
    const chunks: string[] = [];
    const write = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      chunks.push(String(chunk));
      return true;
    });
    const argv = process.argv;
    process.argv = ['node', 'forkmap', ...args];
    try {
      await import('../src/bin/forkmap.js');
    } finally {
      process.argv = argv;
      write.mockRestore();
    }
    return { loaded, main, stdout: chunks.join('') };
  }

  it.each(['-v', '-V', '--version'])(
    'answers %s without loading the command graph',
    async (flag) => {
      const { loaded, main, stdout } = await runBin([flag]);
      expect(stdout).toBe(`${VERSION}\n`);
      expect(loaded).not.toHaveBeenCalled();
      expect(main).not.toHaveBeenCalled();
    },
  );

  it('loads the command graph for every other invocation', async () => {
    const { loaded, main, stdout } = await runBin(['validate', keyless]);
    expect(stdout).toBe('');
    expect(loaded).toHaveBeenCalledOnce();
    expect(main).toHaveBeenCalledOnce();
  });
});

describe('usage errors', () => {
  it('rejects an unknown command with exit code 2 and the list of commands', async () => {
    const result = await forkmap(['explode']);
    expect(result.code).toBe(2);
    expect(result.stderr).toBe('');
    expect(result.toon()).toEqual({
      error: 'Unknown command: explode',
      code: 'VALIDATION_ERROR',
      help: ['Commands: validate, open, setup', 'Run `forkmap --help` for usage'],
    });
  });

  it('rejects an unknown flag by name and lists the valid ones', async () => {
    const result = await forkmap(['validate', keyless, '--jsn']);
    expect(result.code).toBe(2);
    expect(result.toon()).toEqual({
      error: 'Unknown flag --jsn for `validate`',
      code: 'VALIDATION_ERROR',
      help: [
        'Valid flags for `validate`: --json, --full (--help always allowed)',
        'Usage: forkmap validate <graph> [--json] [--full]',
      ],
    });
  });

  it.each([
    [['validate'], 'Missing <graph> for `validate`'],
    [['validate', 'a.json', 'b.json'], 'Expected 1 argument (<graph>) for `validate`, got 2'],
    [['validate', keyless, '--json=yes'], '--json does not take a value'],
    [['validate', keyless, '--json', '--json'], '--json was given more than once'],
    [['open', keyless, '--port'], '-p, --port requires a value <port>'],
    [
      ['open', keyless, '--port', 'http'],
      '--port expects a port number between 0 and 65535, got http',
    ],
    [
      ['open', keyless, '--port=70000'],
      '--port expects a port number between 0 and 65535, got 70000',
    ],
    [['open', keyless, '--open'], 'Unknown flag --open for `open`'],
    [['validate', keyless, '-x'], 'Unknown flag -x for `validate`'],
    [['validate', keyless, '-xyz'], 'Unknown flag -xyz for `validate`'],
    [['open', keyless, '-p70000'], '--port expects a port number between 0 and 65535, got 70000'],
    [['setup', 'hooks', '--project'], 'Unknown flag --project for `setup`'],
    [['setup', 'skill'], 'Unknown setup target: skill'],
    [['--json', 'validate', keyless], 'Flags must come after the command'],
    [['help', 'validate'], 'Unknown command: help'],
  ])('rejects `%s` with exit code 2', async (args, message) => {
    const result = await forkmap(args);
    expect(result.code).toBe(2);
    expect(result.stderr).toBe('');
    expect(result.toon()).toMatchObject({ error: message, code: 'VALIDATION_ERROR' });
    expect(result.toon().help).toEqual(expect.any(Array));
  });
});

describe('skill', () => {
  it('is committed exactly as the CLI generates it', () => {
    const committed = readFileSync(join(import.meta.dirname, '..', '..', '..', SKILL_PATH), 'utf8');
    // Regenerate with `pnpm build && pnpm --filter forkmap skill`.
    expect(committed).toBe(skillMarkdown());
  });

  it('covers every command and holds no live state', () => {
    const skill = skillMarkdown();
    expect(skill).toMatch(/^---\nname: forkmap\ndescription: '.+'\n---\n/);
    for (const { usage } of PUBLISHED) expect(skill).toContain(`\n- \`${usage}\`: `);
    expect(skill).not.toContain('.forkmap.json,');
    expect(skill).not.toContain('npx');
  });
});
