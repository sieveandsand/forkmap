import { resolve } from 'node:path';
import { activeDecisions, scoreUniverse, solveUniverse, universeKey } from '@forkmap/core';
import type { Decision } from '@forkmap/core';
import { usageError } from '../args.js';
import type { CommandSpec } from '../command.js';
import { loadGraphFile } from '../load-graph.js';
import { analyzeGraph, errorsOf, isUnreadable, issueLists, statsFields } from '../summary.js';
import { blocks, displayPath, helpBlock, shellArg, toon, truncate } from '../toon.js';

/** Decision fields beyond the default `id,title,options,recommended`, for `--fields`. */
const EXTRA_FIELDS = [
  'impact',
  'reversibility',
  'question',
  'whyItMatters',
  'appliesWhen',
] as const;
type ExtraField = (typeof EXTRA_FIELDS)[number];

function parseFields(value: string | true | undefined): ExtraField[] {
  if (typeof value !== 'string') return [];
  const fields = value
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  if (fields.length === 0) {
    throw usageError(`--fields needs at least one of ${EXTRA_FIELDS.join(', ')}`, showCommand);
  }
  const unknown = fields.filter((field) => !(EXTRA_FIELDS as readonly string[]).includes(field));
  if (unknown.length > 0) {
    throw usageError(
      `Unknown decision field${unknown.length === 1 ? '' : 's'} for --fields: ${unknown.join(', ')}; choose from ${EXTRA_FIELDS.join(', ')}`,
      showCommand,
    );
  }
  return [...new Set(fields)] as ExtraField[];
}

export const showCommand: CommandSpec = {
  name: 'show',
  usage: 'forkmap show <graph> [--full] [--fields <a,b>]',
  summary: 'Summarize a graph: its feature, priorities, decisions and the recommended universe',
  args: [{ name: 'graph', description: 'path to a forkmap graph JSON file' }],
  flags: [
    {
      name: 'full',
      description: 'show complete text and every issue (default: text cut at 500 characters)',
    },
    {
      name: 'fields',
      value: '<a,b>',
      description: `add decision fields: ${EXTRA_FIELDS.join(', ')}`,
    },
  ],
  examples: [
    'forkmap show examples/s32k344-keyless-entry.forkmap.json',
    'forkmap show graph.forkmap.json --full',
    'forkmap show graph.forkmap.json --fields impact,appliesWhen',
  ],
  run: async ({ positionals, flags }, { io, cwd, homeDir }) => {
    const [graphPath = ''] = positionals;
    const full = flags.has('full');
    const extra = parseFields(flags.get('fields'));
    const payload = await loadGraphFile(resolve(cwd, graphPath));
    const file = displayPath(payload.source.path ?? graphPath, cwd, homeDir);
    const arg = shellArg(file);

    if (payload.status === 'invalid') {
      const lists = issueLists(payload, full);
      io.out(
        blocks(
          toon({
            graph: {
              file,
              status: 'invalid',
              errors: errorsOf(payload).length,
              warnings: payload.warnings.length,
            },
          }),
          lists.text,
          helpBlock(
            isUnreadable(payload)
              ? ['Run `forkmap` to list the graph files under the current directory']
              : [
                  ...(lists.cut.length > 0
                    ? [`Run \`forkmap show ${arg} --full\` to list all ${lists.cut.join(' and ')}`]
                    : []),
                  `Fix the errors above, then run \`forkmap validate ${arg}\``,
                ],
          ),
        ),
      );
      return 1;
    }

    const { graph } = payload;
    const { index, ranking, stats } = analyzeGraph(graph);
    const solved = solveUniverse(index);
    const active = new Set(activeDecisions(index, solved.universe.choices));
    const ranked = ranking.universes.find(
      (universe) => universe.key === universeKey(index, solved.universe),
    );

    let truncated = false;
    const text = (value: string) => {
      const cut = truncate(value, full);
      truncated ||= cut.truncated;
      return cut.text;
    };
    const extraValue = (decision: Decision, field: ExtraField): string | null => {
      if (field === 'appliesWhen') return decision.appliesWhen?.join(' or ') ?? null;
      if (field === 'question' || field === 'whyItMatters') return text(decision[field]);
      return decision[field];
    };

    const output = toon({
      graph: {
        file,
        id: graph.id,
        title: graph.title,
        request: text(graph.feature.request),
        ...(graph.feature.context ? { context: text(graph.feature.context) } : {}),
        status: 'valid',
        warnings: payload.warnings.length,
        ...statsFields(stats),
      },
      priorities: graph.priorities.map(({ axis, label, category, weight }) => ({
        axis,
        label,
        category,
        weight,
      })),
      decisions: index.sequence.map((id) => {
        const decision = index.decisions.get(id) as Decision;
        return {
          id,
          title: decision.title,
          options: decision.options.length,
          recommended: active.has(id) ? (solved.universe.choices[id] ?? null) : 'inactive',
          ...Object.fromEntries(extra.map((field) => [field, extraValue(decision, field)])),
        };
      }),
      recommended: {
        rank: ranked?.rank ?? `outside the ranked top ${stats.rankedUniverses}`,
        contender: ranked?.contender ?? null,
        score: Math.round(scoreUniverse(index, solved.universe).weighted * 100) / 100,
        consistent: solved.consistent,
      },
    });

    const help: string[] = [];
    if (truncated) help.push(`Run \`forkmap show ${arg} --full\` for the complete text`);
    if (payload.warnings.length > 0) {
      help.push(
        `Run \`forkmap validate ${arg}\` to list the ${payload.warnings.length === 1 ? 'warning' : `${payload.warnings.length} warnings`}`,
      );
    }
    help.push(`Run \`forkmap open ${arg}\` to explore and compare universes in the browser viewer`);
    io.out(blocks(output, helpBlock(help)));
    return 0;
  },
};
