import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { forkmap, tempDir } from './helpers.js';

/** A built-looking entry point and an empty home and project to install into. */
function sandbox({ executable = true } = {}) {
  const root = tempDir();
  const bin = join(root, 'pkg', 'dist', 'bin', 'forkmap.js');
  mkdirSync(join(root, 'pkg', 'dist', 'bin'), { recursive: true });
  writeFileSync(bin, '#!/usr/bin/env node\n');
  if (executable) chmodSync(bin, 0o755);
  const homeDir = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(homeDir);
  mkdirSync(project);
  return { bin, homeDir, project };
}

function claudeHooks(path: string): string[] {
  const settings = JSON.parse(readFileSync(path, 'utf8')) as {
    hooks: { SessionStart: { hooks: { command: string }[] }[] };
  };
  return settings.hooks.SessionStart.flatMap((group) => group.hooks.map((hook) => hook.command));
}

describe('forkmap setup hooks', () => {
  it('installs session-start hooks for Claude Code, Codex and OpenCode, then is a no-op', async () => {
    const { bin, homeDir, project } = sandbox();
    const first = await forkmap(['setup', 'hooks'], { bin, homeDir, cwd: project });
    expect(first.code).toBe(0);
    expect(first.toon()).toEqual({
      hooks: {
        status: 'installed',
        scope: 'user',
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
        scope: 'user',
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

  it('installs into the project with --project', async () => {
    const { bin, homeDir, project } = sandbox();
    const result = await forkmap(['setup', 'hooks', '--project'], { bin, homeDir, cwd: project });
    expect(result.code).toBe(0);
    expect(result.toon().hooks).toMatchObject({
      status: 'installed',
      scope: 'project',
      updated: [
        '.claude/settings.json',
        '.codex/hooks.json',
        '~/.codex/config.toml',
        '.opencode/plugins/axi-forkmap.js',
      ],
    });
    expect(claudeHooks(join(project, '.claude', 'settings.json'))).toEqual([bin]);
    expect(existsSync(join(homeDir, '.claude'))).toBe(false);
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
