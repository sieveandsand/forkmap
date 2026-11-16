import type { Edge, EdgeProps } from '@xyflow/react';
import { memo, useMemo } from 'react';
import { roundedPath, type Point } from '../../model/layout';
import { useViewer } from '../../state/store';

export type RouteEdgeData = { points: Point[]; kind: string; toPruned: boolean };
export type RouteEdgeType = Edge<RouteEdgeData, 'route'>;

/** Draws the orthogonal route ELK computed, with rounded corners. */
export const RouteEdge = memo(function RouteEdge({ id, data }: EdgeProps<RouteEdgeType>) {
  const onPath = useViewer((s) => s.path.edges.has(id));
  const onB = useViewer((s) => s.compareB !== null && s.bPath.edges.has(id));
  const d = useMemo(() => roundedPath(data?.points ?? [], 12), [data?.points]);
  const className = [
    'fm-edge',
    data?.toPruned ? 'to-pruned' : '',
    onPath ? 'on-path' : '',
    onB && !onPath ? 'on-b' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return <path d={d} className={className} fill="none" />;
});

export const edgeTypes = { route: RouteEdge };
