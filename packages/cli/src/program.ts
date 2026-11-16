import { Command, CommanderError } from 'commander';
import { registerOpen } from './commands/open.js';
import { registerValidate } from './commands/validate.js';
import { processIo, type Io } from './io.js';
import { VERSION } from './version.js';

/** Context shared by every command. New commands (explore, mcp, …) register the same way. */
export interface CommandContext {
  io: Io;
  /** Set by a command to report its exit code. */
  setExitCode: (code: number) => void;
}

export type CommandRegistrar = (program: Command, context: CommandContext) => void;

const commands: CommandRegistrar[] = [registerOpen, registerValidate];

export function createProgram(context: CommandContext): Command {
  const program = new Command('forkmap')
    .description("Explore a feature's implementation approaches as a graph of parallel universes.")
    .version(VERSION, '-v, --version')
    .showHelpAfterError()
    .configureOutput({
      writeOut: (text) => context.io.out(text),
      writeErr: (text) => context.io.err(text),
    })
    .exitOverride();
  for (const register of commands) register(program, context);
  return program;
}

/** Run the CLI and resolve with the process exit code. */
export async function run(argv: readonly string[], io: Io = processIo): Promise<number> {
  let exitCode = 0;
  const program = createProgram({ io, setExitCode: (code) => (exitCode = code) });
  try {
    await program.parseAsync([...argv]);
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode;
    io.err(error instanceof Error ? (error.stack ?? error.message) : String(error));
    return 1;
  }
  return exitCode;
}
