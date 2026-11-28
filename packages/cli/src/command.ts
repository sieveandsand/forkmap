import type { Io } from './io.js';

/** One sentence that identifies the tool in the home view, the help and the skill. */
export const DESCRIPTION =
  "Explore a feature's implementation approaches as a graph of parallel universes with grounded tradeoffs: list, validate and open forkmap graphs (*.forkmap.json).";

export interface FlagSpec {
  /** Long name without the leading dashes, such as `port` or `no-open`. */
  name: string;
  short?: string;
  /** Placeholder for the value, such as `<port>`. Boolean flags leave it out. */
  value?: string;
  description: string;
}

export interface ArgSpec {
  name: string;
  description: string;
}

export interface ParsedArgs {
  positionals: string[];
  /** Flags by long name: the value, or `true` for a boolean flag. */
  flags: Map<string, string | true>;
}

/** Everything a command needs from the process, injectable so commands can be tested. */
export interface CommandContext {
  io: Io;
  /** Directory relative paths resolve against; graphs are found in its enclosing repository. */
  cwd: string;
  /** Path of the running executable, as the process was started. */
  bin: string;
  /** Home directory for collapsing paths and installing hooks. */
  homeDir: string;
}

export interface CommandSpec {
  name: string;
  /** Short usage line, such as `forkmap validate <graph> [--json] [--full]`. */
  usage: string;
  /** One line for the top-level help and the skill. */
  summary: string;
  /** Required positional arguments, in order. */
  args: ArgSpec[];
  flags: FlagSpec[];
  examples: string[];
  /** Write the result to `context.io` and resolve with the exit code. */
  run: (input: ParsedArgs, context: CommandContext) => Promise<number>;
}
