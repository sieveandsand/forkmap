import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../src/program.js';
import { SKILL_PATH, skillMarkdown } from '../src/skill.js';
import { VERSION } from '../src/version.js';
import { forkmap, keyless } from './helpers.js';

const src = join(import.meta.dirname, '..', 'src');

describe('help', () => {
  it('lists every command at the top level', async () => {
    const result = await forkmap(['--help']);
    expect(result.code).toBe(0);
    expect(result.text).toMatch(/^usage: forkmap \[command\] \[args\] \[flags\]/);
    for (const command of COMMANDS) expect(result.text).toContain(command.summary);
    expect((await forkmap(['-h'])).text).toBe(result.text);
    expect((await forkmap(['help'])).text).toBe(result.text);
  });

  it.each(COMMANDS.map((command) => [command.name, command] as const))(
    'gives `%s` a concise reference with every flag and examples',
    async (name, command) => {
      const result = await forkmap([name, '--help']);
      expect(result.code).toBe(0);
      expect(result.text).toMatch(new RegExp(`^usage: ${command.usage.replace(/[[\]]/g, '\\$&')}`));
      for (const flag of command.flags) expect(result.text).toContain(`--${flag.name}`);
      expect(result.text).toContain('--help: show this help');
      expect(result.text).toMatch(/examples\[[2-9]\]:/);
      // Only this command, not the whole manual.
      for (const other of COMMANDS.filter((c) => c !== command)) {
        expect(result.text).not.toContain(other.usage);
      }
      expect((await forkmap(['help', name])).text).toBe(result.text);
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

  it('answers from a fast path that loads nothing but the version', () => {
    const bin = readFileSync(join(src, 'bin', 'forkmap.ts'), 'utf8');
    const staticImports = [...bin.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(staticImports).toEqual(['axi-sdk-js/fast-path', '../version.js']);
    expect(bin).toContain("await import('../program.js')");
    const version = readFileSync(join(src, 'version.ts'), 'utf8');
    const versionImports = [...version.matchAll(/from '([^']+)'/g)].map((m) => m[1]);
    expect(versionImports.every((name) => name?.startsWith('node:'))).toBe(true);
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
      help: ['Commands: show, validate, open, setup', 'Run `forkmap --help` for usage'],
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
    [['show', keyless, '-x'], 'Unknown flag -x for `show`'],
    [['show', keyless, '-xyz'], 'Unknown flag -xyz for `show`'],
    [['open', keyless, '-p70000'], '--port expects a port number between 0 and 65535, got 70000'],
    [['setup', 'hooks', '--user'], 'Unknown flag --user for `setup`'],
    [['setup', 'skill'], 'Unknown setup target: skill'],
    [['--json', 'validate', keyless], 'Flags must come after the command'],
    [['help', 'show', 'open'], '`help` takes at most one command'],
    [['help', 'explode'], 'Unknown command: explode'],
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
    for (const command of COMMANDS) expect(skill).toContain(command.usage);
    expect(skill).not.toContain('.forkmap.json,');
    expect(skill).not.toContain('npx');
  });
});
