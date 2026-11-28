import { homedir } from 'node:os';
import { AxiError, exitCodeForError } from 'axi-sdk-js';
import { commandHelp, parseArgs, USAGE, wantsHelp } from './args.js';
import type { CommandContext, CommandSpec } from './command.js';
import { home } from './commands/home.js';
import { openCommand } from './commands/open.js';
import { setupCommand } from './commands/setup.js';
import { showCommand } from './commands/show.js';
import { validateCommand } from './commands/validate.js';
import { processIo, type Io } from './io.js';
import { errorBlock } from './toon.js';
import { VERSION } from './version.js';

/** Every command, in help order. New commands (explore, mcp, …) register here. */
export const COMMANDS: readonly CommandSpec[] = [
  showCommand,
  validateCommand,
  openCommand,
  setupCommand,
];

const VERSION_FLAGS = new Set(['-v', '-V', '--version']);

export function topLevelHelp(): string {
  const width = Math.max(...COMMANDS.map((command) => commandUsage(command).length));
  return [
    'usage: forkmap [command] [args] [flags]',
    `commands[${COMMANDS.length + 1}]:`,
    `  ${'(none)'.padEnd(width)}  List the forkmap graphs under the current directory`,
    ...COMMANDS.map((command) => `  ${commandUsage(command).padEnd(width)}  ${command.summary}`),
    'flags:',
    '  --help on any command (or `forkmap help <command>`), -v/-V/--version',
    'exit codes:',
    '  0 success, 1 the graph is invalid or the command failed, 2 usage error',
    'examples:',
    '  forkmap',
    '  forkmap show examples/s32k344-keyless-entry.forkmap.json',
    '  forkmap validate graph.forkmap.json --json',
    '  forkmap open graph.forkmap.json --no-open',
    '  forkmap setup hooks',
  ].join('\n');
}

/** `validate <graph>`: the usage line without the tool name and optional flags. */
function commandUsage(command: CommandSpec): string {
  return command.usage.replace(/^forkmap /, '').replace(/\s*\[.*$/, '');
}

function findCommand(name: string): CommandSpec {
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (!command) {
    throw new AxiError(`Unknown command: ${name}`, USAGE, [
      `Commands: ${COMMANDS.map((candidate) => candidate.name).join(', ')}`,
      'Run `forkmap --help` for usage',
    ]);
  }
  return command;
}

async function dispatch(args: readonly string[], context: CommandContext): Promise<number> {
  const [first, ...rest] = args;
  if (first === undefined) return home(context);
  if (args.length === 1 && (first === '--help' || first === '-h')) {
    context.io.out(topLevelHelp());
    return 0;
  }
  if (args.length === 1 && VERSION_FLAGS.has(first)) {
    context.io.out(VERSION);
    return 0;
  }
  if (first.startsWith('-')) {
    throw new AxiError('Flags must come after the command', USAGE, [
      'Run `forkmap <command> [args] [flags]`',
      `Move \`${first}\` after the command instead of before it`,
    ]);
  }
  if (first === 'help') {
    if (rest.length > 1) {
      throw new AxiError('`help` takes at most one command', USAGE, [
        'Run `forkmap help <command>`',
      ]);
    }
    context.io.out(rest[0] === undefined ? topLevelHelp() : commandHelp(findCommand(rest[0])));
    return 0;
  }
  const command = findCommand(first);
  if (wantsHelp(rest)) {
    context.io.out(commandHelp(command));
    return 0;
  }
  return command.run(parseArgs(rest, command), context);
}

export interface RunOptions {
  /** Directory to resolve paths and discover graphs from. Defaults to the process cwd. */
  cwd?: string;
  /** Home directory for collapsing paths and installing hooks. Defaults to the user's. */
  homeDir?: string;
}

/**
 * Run the CLI and resolve with the process exit code. Everything for the agent goes to `io.out`
 * as TOON, errors included; failures never leak a stack trace.
 */
export async function run(
  argv: readonly string[],
  io: Io = processIo,
  options: RunOptions = {},
): Promise<number> {
  const context: CommandContext = {
    io,
    cwd: options.cwd ?? process.cwd(),
    bin: argv[1] ?? 'forkmap',
    homeDir: options.homeDir ?? homedir(),
  };
  try {
    return await dispatch(argv.slice(2), context);
  } catch (error) {
    if (error instanceof AxiError) {
      io.out(errorBlock(error.message, error.code, error.suggestions));
      return exitCodeForError(error);
    }
    io.out(errorBlock(error instanceof Error ? error.message : String(error), 'UNKNOWN'));
    return 1;
  }
}

/** The executable's entry: run against the real process, ending quietly if stdout closes early. */
export async function main(): Promise<void> {
  process.stdout.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EPIPE') throw error;
    process.exit(0);
  });
  process.exitCode = await run(process.argv);
}
