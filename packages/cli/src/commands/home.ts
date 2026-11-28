import { dirname, sep } from 'node:path';
import { DESCRIPTION, type CommandContext } from '../command.js';
import {
  discoverGraphs,
  enclosingRepository,
  GRAPH_SUFFIX,
  rawTitle,
  SCAN_LIMIT,
} from '../discover.js';
import { loadGraphFile } from '../load-graph.js';
import { issueSummary } from '../summary.js';
import { blocks, collapseHome, displayPath, helpBlock, toon } from '../toon.js';

/** Graphs listed in the home view; the scan still counts every file it finds. */
export const HOME_LIMIT = 100;

/** The next steps the home view suggests; the skill repeats them. */
export const HOME_HELP = [
  "Run `forkmap validate <file>` to list a graph's errors and warnings",
  'Run `forkmap open <file>` to explore a graph in the browser viewer',
];

/** Suggested when no graph is listed, for graph files discovery does not find. */
const PATH_HELP = [
  'Run `forkmap validate <path>` to check a graph file with another name',
  'Run `forkmap open <path>` to explore a graph file in the browser viewer',
];

/**
 * Running `forkmap` with no arguments: identify the tool, then list the graph files in the git
 * repository that encloses the current directory. This is also what the session-start hooks
 * inject as ambient context, so it stays cheap (validation only, no ranking) and small, and never
 * scans outside a repository, or a repository that spans the home directory or the filesystem.
 */
export async function home({ io, cwd, bin, homeDir }: CommandContext): Promise<number> {
  const header = toon({ bin: collapseHome(bin, homeDir), description: DESCRIPTION });
  const root = await enclosingRepository(cwd);
  const skipped =
    root === null
      ? `${collapseHome(cwd, homeDir)} is not inside a git repository`
      : root === dirname(root) || root === homeDir || homeDir.startsWith(root + sep)
        ? `the enclosing git repository ${collapseHome(root, homeDir)} is too broad to scan (it covers your home directory or the whole filesystem)`
        : null;
  if (root === null || skipped !== null) {
    io.out(
      blocks(
        header,
        toon({ graphs: `0 forkmap graphs listed: ${skipped}` }),
        helpBlock([
          "Run `forkmap` from inside a project's git repository to list its graphs",
          ...PATH_HELP,
        ]),
      ),
    );
    return 0;
  }
  const { files, incomplete } = await discoverGraphs(root);
  const listed = files.slice(0, HOME_LIMIT);
  const rows = await Promise.all(
    listed.map(async (path) => {
      const payload = await loadGraphFile(path);
      return {
        file: displayPath(path, cwd, homeDir),
        title: payload.status === 'ok' ? payload.graph.title : await rawTitle(path),
        status: payload.status === 'ok' ? 'valid' : 'invalid',
        issues: issueSummary(payload),
      };
    }),
  );

  const notes: Record<string, string> = {};
  if (files.length > listed.length) {
    notes.count = `${listed.length} of ${files.length} graphs shown`;
  }
  if (incomplete) {
    notes.scan = `stopped after ${SCAN_LIMIT} directories; graphs deeper in the tree are not listed`;
  }

  if (rows.length === 0) {
    const graphs = `0 forkmap graphs (*${GRAPH_SUFFIX}) found in the git repository ${collapseHome(root, homeDir)}`;
    io.out(blocks(header, toon({ ...notes, graphs }), helpBlock(PATH_HELP)));
    return 0;
  }

  io.out(blocks(header, toon({ ...notes, graphs: rows }), helpBlock(HOME_HELP)));
  return 0;
}
