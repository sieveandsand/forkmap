import { formatIssues, indexGraph, rankUniverses, type GraphPayload } from '@forkmap/core';
import { style } from './io.js';

export interface GraphStats {
  decisions: number;
  options: number;
  universes: number;
  universesTruncated: boolean;
  contenders: number;
}

export function graphStats(payload: Extract<GraphPayload, { status: 'ok' }>): GraphStats {
  const index = indexGraph(payload.graph);
  const ranking = rankUniverses(index);
  return {
    decisions: payload.graph.decisions.length,
    options: payload.graph.decisions.reduce((sum, d) => sum + d.options.length, 0),
    universes: ranking.universes.length,
    universesTruncated: ranking.truncated,
    contenders: ranking.contenders,
  };
}

export function describeStats(stats: GraphStats): string {
  const universes = `${stats.universes.toLocaleString('en-US')}${stats.universesTruncated ? '+' : ''}`;
  return `${stats.decisions} decisions · ${stats.options} options · ${universes} universes · ${stats.contenders} contenders`;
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
