import { AxiError } from 'axi-sdk-js';
import type { CommandSpec, FlagSpec, ParsedArgs } from './command.js';

/** The SDK maps this code to exit code 2: the invocation itself is wrong. */
export const USAGE = 'VALIDATION_ERROR';

/** `--help` is the one flag every command accepts; `-h` is its short form. */
export function wantsHelp(args: readonly string[]): boolean {
  return args.some((arg) => arg === '--help' || arg === '-h');
}

function flagLabel(flag: FlagSpec): string {
  return flag.short ? `-${flag.short}, --${flag.name}` : `--${flag.name}`;
}

/** A usage error that carries the command's valid flags and usage, so one retry fixes it. */
export function usageError(message: string, command: CommandSpec): AxiError {
  const valid = command.flags.map((flag) => `--${flag.name}`);
  return new AxiError(message, USAGE, [
    valid.length > 0
      ? `Valid flags for \`${command.name}\`: ${valid.join(', ')} (--help always allowed)`
      : `\`${command.name}\` takes no flags besides --help`,
    `Usage: ${command.usage}`,
  ]);
}

/**
 * Parse a command's arguments against its declared flags and positional arguments. Unknown
 * flags, missing values and the wrong number of arguments are rejected by name before the
 * command runs; nothing is silently ignored.
 */
export function parseArgs(args: readonly string[], command: CommandSpec): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] as string;
    if (arg === '--') {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (!arg.startsWith('-') || arg === '-') {
      positionals.push(arg);
      continue;
    }
    // `--flag=value`, or a short flag with its value attached, as in `-p4870`.
    const equals = arg.startsWith('--') ? arg.indexOf('=') : -1;
    const attached = !arg.startsWith('--') && arg.length > 2;
    const token = equals !== -1 ? arg.slice(0, equals) : attached ? arg.slice(0, 2) : arg;
    const inline = equals !== -1 ? arg.slice(equals + 1) : attached ? arg.slice(2) : undefined;
    const flag = command.flags.find(
      (candidate) =>
        token === `--${candidate.name}` ||
        (candidate.short !== undefined && token === `-${candidate.short}`),
    );
    if (!flag || (attached && flag.value === undefined)) {
      throw usageError(`Unknown flag ${attached ? arg : token} for \`${command.name}\``, command);
    }
    if (flags.has(flag.name)) {
      throw usageError(`${flagLabel(flag)} was given more than once`, command);
    }
    if (flag.value === undefined) {
      if (inline !== undefined) {
        throw usageError(`--${flag.name} does not take a value`, command);
      }
      flags.set(flag.name, true);
      continue;
    }
    const value = inline ?? args[i + 1];
    if (value === undefined || (inline === undefined && value.startsWith('-'))) {
      throw usageError(`${flagLabel(flag)} requires a value ${flag.value}`, command);
    }
    if (inline === undefined) i++;
    flags.set(flag.name, value);
  }

  const expected = command.args.length;
  if (positionals.length !== expected) {
    const names = command.args.map((arg) => `<${arg.name}>`).join(' ');
    const message =
      positionals.length < expected
        ? `Missing ${names} for \`${command.name}\``
        : expected === 0
          ? `\`${command.name}\` takes no arguments, got ${positionals.length}`
          : `Expected ${expected} argument${expected === 1 ? '' : 's'} (${names}) for \`${command.name}\`, got ${positionals.length}`;
    throw usageError(message, command);
  }
  return { positionals, flags };
}

/** Concise reference for one command: usage, arguments, flags with defaults, and examples. */
export function commandHelp(command: CommandSpec): string {
  const lines = [`usage: ${command.usage}`, `description: ${command.summary}`];
  if (command.args.length > 0) {
    lines.push(`args[${command.args.length}]:`);
    for (const arg of command.args) lines.push(`  <${arg.name}>: ${arg.description}`);
  }
  lines.push(`flags[${command.flags.length + 1}]:`);
  for (const flag of command.flags) {
    lines.push(`  ${flagLabel(flag)}${flag.value ? ` ${flag.value}` : ''}: ${flag.description}`);
  }
  lines.push('  --help: show this help');
  lines.push(`examples[${command.examples.length}]:`);
  for (const example of command.examples) lines.push(`  ${example}`);
  return lines.join('\n');
}
