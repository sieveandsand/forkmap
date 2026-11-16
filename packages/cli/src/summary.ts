import { formatIssues, indexGraph, rankUniverses, type GraphPayload } from '@forkmap/core';
import { style } from './io.js';

export interface GraphStats {
  decisions: number;
  options: number;
  universes: number;
  universesTruncated: boolean;
  /** Universes ranked: all of them, or only the best when the count is truncated. */
  rankedUniverses: number;
  /** The search budget ran out, so the ranked universes are the best found, not the exact best. */
  rankingApproximate: boolean;
  /** Contenders among the ranked universes. */
  contenders: number;
}

export function graphStats(payload: Extract<GraphPayload, { status: 'ok' }>): GraphStats {
  const index = indexGraph(payload.graph);
  const ranking = rankUniverses(index);
  return {
    decisions: payload.graph.decisions.length,
    options: payload.graph.decisions.reduce((sum, d) => sum + d.options.length, 0),
    universes: ranking.total,
    universesTruncated: ranking.truncated,
    rankedUniverses: ranking.universes.length,
    rankingApproximate: ranking.approximate,
    contenders: ranking.contenders,
  };
}

export function describeStats(stats: GraphStats): string {
  const universes = `${stats.universes.toLocaleString('en-US')}${stats.universesTruncated ? '+' : ''}`;
  const ranked = stats.rankedUniverses.toLocaleString('en-US');
  const top = `${stats.rankingApproximate ? 'an approximate' : 'the'} top ${ranked}`;
  const contenders = stats.universesTruncated
    ? `${stats.contenders} contenders among ${top}`
    : `${stats.contenders} contenders`;
  return `${stats.decisions} decisions · ${stats.options} options · ${universes} universes · ${contenders}`;
}

/** Human-readable problems with a payload, or an empty string when there are none. */
export function describeIssues(payload: GraphPayload): string {
  const lines: string[] = [];
  if (payload.status === 'invalid') {
    lines.push(style.red(`✗ ${payload.source.name} is not a valid forkmap graph`));
    lines.push(formatIssues(payload.errors));
  }
  if (payload.warnings.length > 0) {
    lines.push(
      style.yellow(`${payload.warnings.length} warning${payload.warnings.length === 1 ? '' : 's'}`),
    );
    lines.push(formatIssues(payload.warnings));
  }
  return lines.join('\n');
}
