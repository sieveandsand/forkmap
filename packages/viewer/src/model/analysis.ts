import {
  indexGraph,
  rankUniverses,
  TOP_UNIVERSES,
  type ForkGraph,
  type RankedUniverse,
} from '@forkmap/core';
import { buildElkGraph, readLayout, type LayoutResult } from './layout.js';

/** How many contenders the viewer keeps; the rail only ever shows the top of the list. */
const KEEP_CONTENDERS = 60;

export interface RankingSummary {
  total: number;
  truncated: boolean;
  /** Number of entries in core's Ranking.universes. */
  ranked: number;
  /** The search budget ran out: ranks and contenders are among the best found, not the best. */
  approximate: boolean;
  /** Contenders among the ranked universes. */
  contenders: number;
  /** Leading entries from core's Ranking.universes. */
  top: RankedUniverse[];
  /** Leading contender entries from core's Ranking.universes. */
  topContenders: RankedUniverse[];
}

export interface Analysis {
  layout: LayoutResult;
  ranking: RankingSummary;
}

interface ElkLike {
  layout: (
    graph: ReturnType<typeof buildElkGraph>['graph'],
  ) => Promise<ReturnType<typeof buildElkGraph>['graph']>;
}

/** Layout and ranking: the two expensive steps, run once per graph (in a worker when possible). */
export async function analyzeGraph(graph: ForkGraph, elk: ElkLike): Promise<Analysis> {
  const index = indexGraph(graph);
  const { graph: elkGraph, edges } = buildElkGraph(index);
  const laidOut = await elk.layout(elkGraph);
  const layout = readLayout(index, laidOut, edges);
  const ranking = rankUniverses(index);
  return {
    layout,
    ranking: {
      total: ranking.total,
      truncated: ranking.truncated,
      ranked: ranking.universes.length,
      approximate: ranking.approximate,
      contenders: ranking.contenders,
      top: ranking.universes.slice(0, TOP_UNIVERSES),
      topContenders: ranking.universes.filter((u) => u.contender).slice(0, KEEP_CONTENDERS),
    },
  };
}

/** Rank of a universe the viewer kept, from either list. */
export function rankOf(ranking: RankingSummary, key: string | null): number | undefined {
  if (key === null) return undefined;
  return (
    ranking.top.find((u) => u.key === key) ?? ranking.topContenders.find((u) => u.key === key)
  )?.rank;
}
