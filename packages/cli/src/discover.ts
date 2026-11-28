import { access, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** Graph files are found by name; any other file can still be passed to a command directly. */
export const GRAPH_SUFFIX = '.forkmap.json';

/** Directories scanned before discovery stops, so a huge tree cannot stall a session start. */
export const SCAN_LIMIT = 2000;

const SKIPPED = new Set(['node_modules']);

export interface Discovery {
  /** Absolute paths of graph files, sorted. */
  files: string[];
  /** The scan stopped at {@link SCAN_LIMIT} directories, so deeper graphs may be missing. */
  incomplete: boolean;
}

/** The root of the git repository that encloses `dir`: the nearest directory with a `.git`. */
export async function enclosingRepository(dir: string): Promise<string | null> {
  for (let current = dir; ; current = dirname(current)) {
    try {
      await access(join(current, '.git'));
      return current;
    } catch {
      if (current === dirname(current)) return null;
    }
  }
}

/**
 * Find `*.forkmap.json` files under `root`, breadth first so the shallowest graphs are found
 * before the scan limit. Hidden directories, `node_modules` and symlinked directories are
 * skipped; unreadable directories are ignored.
 */
export async function discoverGraphs(root: string, limit = SCAN_LIMIT): Promise<Discovery> {
  const files: string[] = [];
  const queue = [root];
  let scanned = 0;
  while (queue.length > 0 && scanned < limit) {
    const dir = queue.shift() as string;
    scanned++;
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('.') && !SKIPPED.has(entry.name)) queue.push(path);
      } else if (entry.name.endsWith(GRAPH_SUFFIX)) {
        if (entry.isFile() || (entry.isSymbolicLink() && (await isFile(path)))) files.push(path);
      }
    }
  }
  return { files: files.sort(), incomplete: queue.length > 0 };
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** The `title` of a graph file that failed validation, when it still has one. */
export async function rawTitle(path: string): Promise<string | null> {
  try {
    const value: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (value && typeof value === 'object' && 'title' in value) {
      const { title } = value;
      if (typeof title === 'string' && title.trim()) return title;
    }
  } catch {
    // Unreadable or not JSON: there is no title to show.
  }
  return null;
}
