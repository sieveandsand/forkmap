import { EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';
import { Ban, Link2 } from 'lucide-react';
import { memo } from 'react';
import { useViewer } from '../../state/store';

/** `tucked`: the target is tucked behind another card, so the edge ends at its deck's edges. */
export type RouteEdgeData = { d: string; unlocks: boolean; tucked: boolean };
export type RouteEdgeType = Edge<RouteEdgeData, 'route'>;

/** The spline ELK routed from an option (or the feature) to the decision that follows it. */
export const RouteEdge = memo(function RouteEdge({ id, data }: EdgeProps<RouteEdgeType>) {
  const onPath = useViewer((s) => s.path.edges.has(id));
  const onB = useViewer((s) => s.compareB !== null && s.bPath.edges.has(id));
  const state = onPath ? 'path' : onB ? 'b' : data?.unlocks ? 'unlock' : 'base';
  const className = [
    'fm-edge',
    data?.unlocks ? 'is-unlock' : '',
    data?.tucked ? 'to-tucked' : '',
    onPath ? 'on-path' : '',
    onB && !onPath ? 'on-b' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <path
      d={data?.d ?? ''}
      className={className}
      fill="none"
      markerEnd={`url(#fm-arrow-${state})`}
    />
  );
});

export type ConstraintEdgeData = {
  kind: 'requires' | 'excludes';
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  /** `right` when both cards share a column band, so the link loops out to the right. */
  side: 'facing' | 'right';
  reason: string;
};
export type ConstraintEdgeType = Edge<ConstraintEdgeData, 'constraint'>;

/**
 * A requires/excludes link between two options: leaves the side of the source card that faces
 * the target and curves into the target's facing side, like the flow edges but dotted.
 */
export const ConstraintEdge = memo(function ConstraintEdge({
  data,
}: EdgeProps<ConstraintEdgeType>) {
  if (!data) return null;
  const { sx, sy, tx, ty, kind } = data;
  const sameSide = data.side === 'right';
  const reach = Math.max(70, Math.abs(tx - sx) * 0.42);
  const c1 = sameSide ? sx + reach : sx + Math.sign(tx - sx || 1) * reach;
  const c2 = sameSide ? tx + reach : tx - Math.sign(tx - sx || 1) * reach;
  const d = `M ${sx} ${sy} C ${c1} ${sy} ${c2} ${ty} ${tx} ${ty}`;
  // Point of the cubic at t = 0.5.
  const mx = 0.125 * sx + 0.375 * c1 + 0.375 * c2 + 0.125 * tx;
  const my = (sy + ty) / 2;
  const Icon = kind === 'requires' ? Link2 : Ban;
  return (
    <>
      <path
        d={d}
        className={`fm-constraint kind-${kind}`}
        fill="none"
        markerEnd={`url(#fm-arrow-${kind})`}
      />
      <EdgeLabelRenderer>
        <div
          className={`fm-constraint-label kind-${kind}`}
          style={{ transform: `translate(-50%, -50%) translate(${mx}px, ${my}px)` }}
          title={data.reason}
        >
          <Icon size={11} strokeWidth={2.4} aria-hidden />
          {kind}
        </div>
      </EdgeLabelRenderer>
    </>
  );
});

export const edgeTypes = { route: RouteEdge, constraint: ConstraintEdge };

/** Arrowheads for each edge state; edges reference them with marker-end. */
export function EdgeMarkers() {
  const markers = ['base', 'unlock', 'path', 'b', 'requires', 'excludes'];
  return (
    <svg className="fm-markers" aria-hidden width="0" height="0">
      <defs>
        {markers.map((name) => (
          <marker
            key={name}
            id={`fm-arrow-${name}`}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5" className={`fm-marker marker-${name}`} />
          </marker>
        ))}
      </defs>
    </svg>
  );
}
