import { resolve } from 'node:path';
import type { CommandSpec } from '../command.js';
import { loadGraphFile } from '../load-graph.js';
import { analyzeGraph, errorsOf, isUnreadable, issueLists, statsFields } from '../summary.js';
import { blocks, displayPath, helpBlock, shellArg, toon } from '../toon.js';

export const validateCommand: CommandSpec = {
  name: 'validate',
  usage: 'forkmap validate <graph> [--json] [--full]',
  summary: 'Check a graph against the forkmap schema and list its errors and warnings',
  args: [{ name: 'graph', description: 'path to a forkmap graph JSON file' }],
  flags: [
    {
      name: 'json',
      description: 'print the complete result as JSON: ok, file, errors, warnings and stats',
    },
    { name: 'full', description: 'list every issue (default: the first 50 of each kind)' },
  ],
  examples: [
    'forkmap validate examples/s32k344-keyless-entry.forkmap.json',
    'forkmap validate graph.forkmap.json --full',
    'forkmap validate graph.forkmap.json --json',
  ],
  run: async ({ positionals, flags }, { io, cwd, homeDir }) => {
    const [graphPath = ''] = positionals;
    const payload = await loadGraphFile(resolve(cwd, graphPath));
    const analysis = payload.status === 'ok' ? analyzeGraph(payload.graph) : undefined;
    const code = payload.status === 'ok' ? 0 : 1;

    if (flags.has('json')) {
      io.out(
        JSON.stringify(
          {
            ok: payload.status === 'ok',
            file: payload.source.path,
            errors: errorsOf(payload),
            warnings: payload.warnings,
            ...(analysis ? { stats: analysis.stats } : {}),
          },
          null,
          2,
        ),
      );
      return code;
    }

    const file = displayPath(payload.source.path ?? graphPath, cwd, homeDir);
    const arg = shellArg(file);
    const lists = issueLists(payload, flags.has('full'));
    const help: string[] = [];
    if (lists.cut.length > 0) {
      help.push(`Run \`forkmap validate ${arg} --full\` to list all ${lists.cut.join(' and ')}`);
    }
    if (isUnreadable(payload)) {
      help.push('Run `forkmap` to list the graph files under the current directory');
    } else if (payload.status === 'invalid') {
      help.push(`Fix the errors above, then rerun \`forkmap validate ${arg}\``);
    } else {
      help.push(`Run \`forkmap show ${arg}\` for its decisions and recommended universe`);
      help.push(`Run \`forkmap open ${arg}\` to explore it in the browser viewer`);
    }
    io.out(
      blocks(
        toon({
          validation: {
            file,
            status: payload.status === 'ok' ? 'valid' : 'invalid',
            errors: errorsOf(payload).length,
            warnings: payload.warnings.length,
            ...(analysis ? statsFields(analysis.stats) : {}),
          },
        }),
        lists.text,
        helpBlock(help),
      ),
    );
    return code;
  },
};
