import { relative, isAbsolute, sep } from 'node:path';
import { encode } from '@toon-format/toon';

/** Serialize structured output as TOON. Commands build plain objects and convert only here. */
export function toon(data: Record<string, unknown>): string {
  return encode(data);
}

/** Next-step suggestions as a TOON list, one per line; empty when there are none. */
export function helpBlock(lines: readonly string[]): string {
  if (lines.length === 0) return '';
  return `help[${lines.length}]:\n${lines.map((line) => `  - ${primitive(line)}`).join('\n')}`;
}

/** A string quoted exactly as TOON requires for a primitive array item. */
function primitive(value: string): string {
  return encode([value]).replace(/^\[1\]: /, '');
}

/** Join rendered blocks, skipping empty ones. */
export function blocks(...parts: string[]): string {
  return parts.filter(Boolean).join('\n');
}

export function errorBlock(message: string, code: string, help: readonly string[] = []): string {
  return blocks(toon({ error: message, code }), helpBlock(help));
}

/** Long text fields are cut to this many characters unless `--full` is given. */
export const TRUNCATE_AT = 500;

export interface Truncated {
  text: string;
  truncated: boolean;
}

/** Cut long text to a preview that states the full size, so the agent knows what is missing. */
export function truncate(text: string, full: boolean, limit = TRUNCATE_AT): Truncated {
  const chars = [...text];
  if (full || chars.length <= limit) return { text, truncated: false };
  return {
    text: `${chars.slice(0, limit).join('').trimEnd()}... (truncated, ${chars.length} chars total)`,
    truncated: true,
  };
}

/** Replace the home directory prefix with `~`. */
export function collapseHome(path: string, home: string): string {
  if (path === home) return '~';
  return home && path.startsWith(home + sep) ? `~${path.slice(home.length)}` : path;
}

/** A path relative to `cwd` when it is inside it, otherwise absolute with `~` for home. */
export function displayPath(path: string, cwd: string, home: string): string {
  const fromCwd = relative(cwd, path);
  if (fromCwd && !fromCwd.startsWith('..') && !isAbsolute(fromCwd)) return fromCwd;
  return collapseHome(path, home);
}

/** Quote a path for a suggested shell command only when it needs it. */
export function shellArg(value: string): string {
  return /^[\w./~@%+=:,-]+$/.test(value) ? value : `'${value.replaceAll("'", "'\\''")}'`;
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;
}
