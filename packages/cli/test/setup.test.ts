import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { forkmap, tempDir } from './helpers.js';

/** A built-looking entry point under `checkout` and an empty home and project to install into. */
function sandbox({ executable = true, checkout = 'pkg' } = {}) {
  const root = tempDir();
  const bin = join(root, checkout, 'dist', 'bin', 'forkmap.js');
  mkdirSync(join(root, checkout, 'dist', 'bin'), { recursive: true });
  writeFileSync(bin, '#!/usr/bin/env node\n');
  if (executable) chmodSync(bin, 0o755);
  const homeDir = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(homeDir);
  mkdirSync(project);
  return { root, bin, homeDir, project };
}

function claudeHooks(path: string): string[] {
  const settings = JSON.parse(readFileSync(path, 'utf8')) as {
    hooks: { SessionStart: { hooks: { command: string }[] }[] };
  };
  return settings.hooks.SessionStart.flatMap((group) => group.hooks.map((hook) => hook.command));
}

describe('forkmap setup hooks', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('installs session-start hooks for Claude Code, Codex and OpenCode, then is a no-op', async () => {
    const { bin, homeDir, project } = sandbox();
    const first = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
    expect(first.code).toBe(0);
    expect(first.toon()).toEqual({
      hooks: {
        status: 'installed',
        agents: 'Claude Code, Codex and OpenCode',
        updated: [
          '~/.claude/settings.json',
          '~/.codex/hooks.json',
          '~/.codex/config.toml',
          '~/.config/opencode/plugins/axi-forkmap.js',
        ],
      },
      help: [
        "Restart your agent session to see forkmap's home view as ambient context",
        'Run `forkmap` to preview what the hook shows in this directory',
      ],
    });
    // The hook runs the home view through the entry point that installed it.
    expect(claudeHooks(join(homeDir, '.claude', 'settings.json'))).toEqual([bin]);
    expect(claudeHooks(join(homeDir, '.codex', 'hooks.json'))).toEqual([bin]);
    expect(readFileSync(join(homeDir, '.codex', 'config.toml'), 'utf8')).toMatch(/hooks = true/);

    const again = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
    expect(again.code).toBe(0);
    expect(again.toon()).toEqual({
      hooks: {
        status: 'already installed (no-op)',
        agents: 'Claude Code, Codex and OpenCode',
      },
    });
    expect(claudeHooks(join(homeDir, '.claude', 'settings.json'))).toEqual([bin]);
  });

  it('keeps unrelated hooks and repairs a moved entry point', async () => {
    const { bin, homeDir, project } = sandbox();
    const settings = join(homeDir, '.claude', 'settings.json');
    mkdirSync(join(homeDir, '.claude'));
    writeFileSync(
      settings,
      JSON.stringify({
        hooks: {
          SessionStart: [
            { matcher: '', hooks: [{ type: 'command', command: 'other-tool', timeout: 5 }] },
            { matcher: '', hooks: [{ type: 'command', command: '/old/forkmap.js', timeout: 10 }] },
          ],
        },
      }),
    );
    const result = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
    expect(result.code).toBe(0);
    expect(claudeHooks(settings)).toEqual(['other-tool', bin]);
  });

  it('refuses an entry point that is not the built CLI', async () => {
    const { homeDir, project } = sandbox();
    const result = await forkmap(['setup', 'hooks'], {
      bin: join(project, 'src', 'bin', 'forkmap.ts'),
      homeDir,
      cwd: project,
    });
    expect(result.code).toBe(1);
    expect(result.toon()).toMatchObject({
      error: expect.stringMatching(/^Hooks must run the built CLI \(dist\/bin\/forkmap\.js\)/),
      code: 'SETUP_ERROR',
    });
    expect(existsSync(join(homeDir, '.claude'))).toBe(false);
  });

  it.skipIf(process.platform === 'win32')(
    'refuses an entry point whose path a shell would split, before writing anything',
    async () => {
      const { bin, homeDir, project } = sandbox({ checkout: 'My Projects' });
      vi.stubEnv('PATH', '');
      const result = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
      expect(result.code).toBe(1);
      expect(result.toon()).toMatchObject({
        error: `The CLI entry point path needs shell quoting, which hook commands do not get: ${bin}`,
        code: 'SETUP_ERROR',
        help: [expect.stringMatching(/^Put it on your PATH as `forkmap`/)],
      });
      expect(existsSync(join(homeDir, '.claude'))).toBe(false);
      expect(existsSync(join(homeDir, '.codex'))).toBe(false);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'installs a non-ASCII entry point path as is, and a shell runs it',
    async () => {
      const { bin, homeDir, project } = sandbox({ checkout: 'Développement' });
      const result = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
      expect(result.code).toBe(0);
      const [command] = claudeHooks(join(homeDir, '.claude', 'settings.json'));
      expect(command).toBe(bin);
      expect(() => execFileSync('/bin/sh', ['-c', command ?? ''], { stdio: 'pipe' })).not.toThrow();
    },
  );

  it.skipIf(process.platform === 'win32')(
    'installs the bare name when a `forkmap` on PATH runs that entry point',
    async () => {
      const { root, bin, homeDir, project } = sandbox({ checkout: 'My Projects' });
      const pathDir = join(root, 'path-bin');
      mkdirSync(pathDir);
      symlinkSync(bin, join(pathDir, 'forkmap'));
      vi.stubEnv('PATH', pathDir);
      const result = await forkmap(['setup', 'hooks'], {
        bin: join(pathDir, 'forkmap'),
        homeDir,
        cwd: project,
      });
      expect(result.code).toBe(0);
      expect(result.toon().hooks).toMatchObject({ status: 'installed' });
      expect(claudeHooks(join(homeDir, '.claude', 'settings.json'))).toEqual(['forkmap']);
      expect(claudeHooks(join(homeDir, '.codex', 'hooks.json'))).toEqual(['forkmap']);
    },
  );

  it.skipIf(process.platform === 'win32')(
    'refuses an entry point that cannot be executed',
    async () => {
      const { bin, homeDir, project } = sandbox({ executable: false });
      const result = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
      expect(result.code).toBe(1);
      expect(result.toon()).toMatchObject({
        error: `The CLI entry point is not executable: ${bin}`,
        code: 'SETUP_ERROR',
        help: [expect.stringMatching(/^Run `chmod \+x /)],
      });
      expect(existsSync(join(homeDir, '.claude'))).toBe(false);
    },
  );
});
