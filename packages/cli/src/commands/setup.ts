import { accessSync, constants, existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  AxiError,
  installSessionStartHooks,
  sessionStartHookStatus,
  type SessionStartHookScope,
} from 'axi-sdk-js';
import { USAGE } from '../args.js';
import type { CommandSpec } from '../command.js';
import { blocks, displayPath, helpBlock, shellArg, toon } from '../toon.js';

/** Hooks are recognized by this marker in their command, so the entry point must contain it. */
const MARKER = 'forkmap';
const ENTRY = `dist/bin/${MARKER}.js`;
const AGENTS = 'Claude Code, Codex and OpenCode';

function readOrNull(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

/** The built entry point the hooks will run, checked before any agent config is touched. */
function entryPoint(bin: string): string {
  let path: string;
  try {
    path = realpathSync(resolve(bin));
  } catch {
    path = resolve(bin);
  }
  if (!path.replaceAll('\\', '/').endsWith(ENTRY)) {
    throw new AxiError(`Hooks must run the built CLI (${ENTRY}), not ${path}`, 'SETUP_ERROR', [
      'Run `pnpm build` in the forkmap checkout, then `node packages/cli/dist/bin/forkmap.js setup hooks`',
    ]);
  }
  if (process.platform !== 'win32') {
    try {
      accessSync(path, constants.X_OK);
    } catch {
      throw new AxiError(`The CLI entry point is not executable: ${path}`, 'SETUP_ERROR', [
        `Run \`chmod +x ${shellArg(path)}\` (or \`pnpm build\`), then rerun \`forkmap setup hooks\``,
      ]);
    }
  }
  return path;
}

export const setupCommand: CommandSpec = {
  name: 'setup',
  usage: 'forkmap setup hooks [--project]',
  summary: `Install or repair session-start hooks that show forkmap's home view to ${AGENTS}`,
  args: [{ name: 'target', description: 'what to set up; only `hooks` is supported' }],
  flags: [
    {
      name: 'project',
      description:
        "install into this directory's .claude, .codex and .opencode config (default: your user config)",
    },
  ],
  examples: ['forkmap setup hooks', 'forkmap setup hooks --project'],
  run: async ({ positionals, flags }, { io, cwd, bin, homeDir }) => {
    const [target] = positionals;
    if (target !== 'hooks') {
      throw new AxiError(`Unknown setup target: ${target}`, USAGE, [
        'Run `forkmap setup hooks` to install session-start hooks',
      ]);
    }
    const scope: SessionStartHookScope = flags.has('project') ? 'project' : 'user';
    const options = {
      marker: MARKER,
      execPath: entryPoint(bin),
      binaryNames: [MARKER],
      scope,
      projectDir: cwd,
      homeDir,
    };

    const before = sessionStartHookStatus(options);
    const paths = [
      before.claude.path,
      before.codex.path,
      before.codex.userFeaturePath,
      before.opencode.path,
    ];
    const snapshot = paths.map(readOrNull);
    const failures: string[] = [];
    installSessionStartHooks({ ...options, onError: (message) => failures.push(message) });
    const after = sessionStartHookStatus(options);
    const updated = paths
      .filter((path, i) => readOrNull(path) !== snapshot[i])
      .map((path) => displayPath(path, cwd, homeDir));
    const installed = after.claude.installed && after.codex.installed && after.opencode.installed;

    if (failures.length > 0 || !installed) {
      io.out(
        blocks(
          toon({
            hooks: { status: 'partial', scope, agents: AGENTS, updated },
            failures: (failures.length > 0 ? failures : ['a hook was not written']).map(
              (message) => ({ message }),
            ),
          }),
          helpBlock(['Fix the files listed above, then rerun `forkmap setup hooks`']),
        ),
      );
      return 1;
    }
    if (updated.length === 0) {
      io.out(toon({ hooks: { status: 'already installed (no-op)', scope, agents: AGENTS } }));
      return 0;
    }
    io.out(
      blocks(
        toon({ hooks: { status: 'installed', scope, agents: AGENTS, updated } }),
        helpBlock([
          "Restart your agent session to see forkmap's home view as ambient context",
          'Run `forkmap` to preview what the hook shows in this directory',
        ]),
      ),
    );
    return 0;
  },
};
