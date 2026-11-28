import {
  formatIssues,
  indexGraph,
  rankUniverses,
  type ForkGraph,
  type GraphIndex,
  type GraphIssue,
  type GraphPayload,
  type Ranking,
} from '@forkmap/core';
import { style } from './io.js';
import { plural, toon } from './toon.js';

export interface GraphStats {
  decisions: number;
  options: number;
  universes: number;
  universesTruncated: boolean;
  /** Number of entries in core's Ranking.universes. */
  rankedUniverses: number;
  /** The search budget ran out, so the ranked universes are the best found, not the exact best. */
  rankingApproximate: boolean;
  /** Contenders among the ranked universes. */
  contenders: number;
}

export interface GraphAnalysis {
  index: GraphIndex;
  ranking: Ranking;
  stats: GraphStats;
}

/** Index and rank a valid graph once; every command that reports counts shares this. */
export function analyzeGraph(graph: ForkGraph): GraphAnalysis {
  const index = indexGraph(graph);
  const ranking = rankUniverses(index);
  return {
    index,
    ranking,
    stats: {
      decisions: graph.decisions.length,
      options: graph.decisions.reduce((sum, d) => sum + d.options.length, 0),
      universes: ranking.total,
      universesTruncated: ranking.truncated,
      rankedUniverses: ranking.universes.length,
      rankingApproximate: ranking.approximate,
      contenders: ranking.contenders,
    },
  };
}

/**
 * The graph counts as output fields. When counting stops at its limit the universe count is a
 * lower bound (`3040` exact, `20000+` partial) and contenders are counted among the best ranked.
 */
export function statsFields(stats: GraphStats): Record<string, number | string> {
  const top = `${stats.rankingApproximate ? 'an approximate' : 'the'} top ${stats.rankedUniverses}`;
  return {
    decisions: stats.decisions,
    options: stats.options,
    universes: stats.universesTruncated ? `${stats.universes}+` : stats.universes,
    contenders: stats.universesTruncated ? `${stats.contenders} among ${top}` : stats.contenders,
  };
}

/** Lists of errors or warnings show this many entries unless `--full` is given. */
export const ISSUE_LIMIT = 50;

export function errorsOf(payload: GraphPayload): GraphIssue[] {
  return payload.status === 'invalid' ? payload.errors : [];
}

/** A compact count of a graph's problems, such as `none` or `2 errors, 1 warning`. */
export function issueSummary(payload: GraphPayload): string {
  const parts = [];
  const errors = errorsOf(payload).length;
  if (errors > 0) parts.push(plural(errors, 'error'));
  if (payload.warnings.length > 0) parts.push(plural(payload.warnings.length, 'warning'));
  return parts.length > 0 ? parts.join(', ') : 'none';
}

/** Whether the payload is invalid only because the file could not be read. */
export function isUnreadable(payload: GraphPayload): boolean {
  return errorsOf(payload).some(
    (issue) => issue.path === '(file)' && issue.message.startsWith('Cannot read file'),
  );
}

export interface IssueReport {
  /** Rendered `errors[N]{path,message}` and `warnings[N]{path,message}` lists, when non-empty. */
  text: string;
  /** Kinds whose list was cut to {@link ISSUE_LIMIT}, with their totals. */
  cut: string[];
}

/** Error and warning lists, each capped to {@link ISSUE_LIMIT} entries unless `full`. */
export function issueLists(payload: GraphPayload, full: boolean): IssueReport {
  const parts: string[] = [];
  const cut: string[] = [];
  for (const [kind, issues] of [
    ['error', errorsOf(payload)],
    ['warning', payload.warnings],
  ] as const) {
    if (issues.length === 0) continue;
    const shown = full ? issues : issues.slice(0, ISSUE_LIMIT);
    if (shown.length < issues.length) cut.push(plural(issues.length, kind));
    parts.push(toon({ [`${kind}s`]: shown.map(({ path, message }) => ({ path, message })) }));
  }
  return { text: parts.join('\n'), cut };
}

/** Human-readable problems with a payload, or an empty string when there are none. */
export function describeIssues(payload: GraphPayload): string {
  const lines: string[] = [];
  if (payload.status === 'invalid') {
    lines.push(style.red(`✗ ${payload.source.name} is not a valid forkmap graph`));
    lines.push(formatIssues(payload.errors));
  }
  if (payload.warnings.length > 0) {
    lines.push(style.yellow(plural(payload.warnings.length, 'warning')));
    lines.push(formatIssues(payload.warnings));
  }
  return lines.join('\n');
}
