import { indexGraph, rankUniverses, type ForkGraph, type RankedUniverse } from '@forkmap/core';
import { buildElkGraph, readLayout, type LayoutResult } from './layout.js';

/** How many ranked universes the viewer keeps; the rail only ever shows the top of the list. */
const KEEP = 60;

export interface RankingSummary {
  total: number;
  truncated: boolean;
  contenders: number;
  /** Best universes overall, in rank order. */
  top: RankedUniverse[];
  /** Best Pareto contenders, in rank order. */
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
      total: ranking.universes.length,
      truncated: ranking.truncated,
      contenders: ranking.contenders,
      top: ranking.universes.slice(0, KEEP),
      topContenders: ranking.universes.filter((u) => u.contender).slice(0, KEEP),
    },
  };
}
