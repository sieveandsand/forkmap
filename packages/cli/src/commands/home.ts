import { DESCRIPTION, type CommandContext } from '../command.js';
import { discoverGraphs, GRAPH_SUFFIX, rawTitle, SCAN_LIMIT } from '../discover.js';
import { loadGraphFile } from '../load-graph.js';
import { issueSummary } from '../summary.js';
import { blocks, collapseHome, displayPath, helpBlock, toon } from '../toon.js';

/** Graphs listed in the home view; the scan still counts every file it finds. */
export const HOME_LIMIT = 100;

/** The next steps the home view suggests; the skill repeats them. */
export const HOME_HELP = [
  "Run `forkmap show <file>` for a graph's decisions and recommended universe",
  "Run `forkmap validate <file>` to list a graph's errors and warnings",
  'Run `forkmap open <file>` to explore a graph in the browser viewer',
];

/**
 * Running `forkmap` with no arguments: identify the tool, then list the graph files under the
 * current directory. This is also what the session-start hooks inject as ambient context, so it
 * stays cheap (validation only, no ranking) and small.
 */
export async function home({ io, cwd, bin, homeDir }: CommandContext): Promise<number> {
  const header = toon({ bin: collapseHome(bin, homeDir), description: DESCRIPTION });
  const { files, incomplete } = await discoverGraphs(cwd);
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
  const scopeHelp: string[] = [];
  if (files.length > listed.length) {
    notes.count = `${listed.length} of ${files.length} graphs shown`;
    scopeHelp.push('Run `forkmap` from a subdirectory to list fewer graphs');
  }
  if (incomplete) {
    notes.scan = `stopped after ${SCAN_LIMIT} directories; graphs deeper in the tree are not listed`;
    scopeHelp.push('Run `forkmap` from the directory that holds your graphs');
  }

  if (rows.length === 0) {
    const graphs = `0 forkmap graphs (*${GRAPH_SUFFIX}) found under ${collapseHome(cwd, homeDir)}`;
    io.out(
      blocks(
        header,
        toon({ ...notes, graphs }),
        helpBlock([
          'Run `forkmap validate <path>` to check a graph file with another name',
          'Run `forkmap open <path>` to explore a graph file in the browser viewer',
          ...scopeHelp,
        ]),
      ),
    );
    return 0;
  }

  // An invalid graph makes validation the most likely next step.
  const [show, validate, open] = HOME_HELP as [string, string, string];
  const next = rows.some((row) => row.status === 'invalid')
    ? [validate, show, open]
    : [show, validate, open];
  io.out(blocks(header, toon({ ...notes, graphs: rows }), helpBlock([...next, ...scopeHelp])));
  return 0;
}
