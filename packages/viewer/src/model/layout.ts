import {
  END_NODE_ID,
  FEATURE_NODE_ID,
  flowEdges,
  type Decision,
  type FlowEdge,
  type GraphIndex,
  type Option,
} from '@forkmap/core';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api.js';

export type NodeKind = 'feature' | 'decision' | 'option' | 'end';

/** Fixed node sizes: layout never has to measure the DOM. CSS uses the same numbers. */
export const NODE_SIZE: Record<NodeKind, { width: number; height: number }> = {
  feature: { width: 296, height: 128 },
  decision: { width: 240, height: 84 },
  option: { width: 264, height: 96 },
  end: { width: 208, height: 64 },
};

export interface Point {
  x: number;
  y: number;
}

export interface LayoutNode {
  id: string;
  kind: NodeKind;
  x: number;
  y: number;
  width: number;
  height: number;
  decisionId?: string;
}

export interface LayoutEdge extends FlowEdge {
  points: Point[];
}

export interface LayoutResult {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

interface PlannedNode {
  id: string;
  kind: NodeKind;
  decisionId?: string;
}

/** Nodes in flow order: feature, then each decision followed by its options, then the end. */
export function planNodes(index: GraphIndex): PlannedNode[] {
  const nodes: PlannedNode[] = [{ id: FEATURE_NODE_ID, kind: 'feature' }];
  for (const decisionId of index.sequence) {
    const decision = index.decisions.get(decisionId) as Decision;
    nodes.push({ id: decisionId, kind: 'decision' });
    for (const option of decision.options) {
      nodes.push({ id: option.id, kind: 'option', decisionId });
    }
  }
  nodes.push({ id: END_NODE_ID, kind: 'end' });
  return nodes;
}

const LAYOUT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.layered.mergeEdges': 'true',
  'elk.layered.nodePlacement.strategy': 'BRANDES_KOEPF',
  'elk.layered.nodePlacement.bk.fixedAlignment': 'BALANCED',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  'elk.layered.spacing.nodeNodeBetweenLayers': '72',
  'elk.layered.spacing.edgeNodeBetweenLayers': '28',
  'elk.spacing.nodeNode': '18',
  'elk.spacing.edgeNode': '18',
  'elk.spacing.edgeEdge': '10',
  'elk.padding': '[top=40,left=40,bottom=40,right=40]',
};

export function buildElkGraph(index: GraphIndex): { graph: ElkNode; edges: FlowEdge[] } {
  const edges = flowEdges(index);
  const children: ElkNode[] = planNodes(index).map((node) => {
    const { width, height } = NODE_SIZE[node.kind];
    return {
      id: node.id,
      width,
      height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: [
        { id: `${node.id}::in`, x: 0, y: height / 2, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'WEST' } },
        { id: `${node.id}::out`, x: width, y: height / 2, width: 0, height: 0, layoutOptions: { 'elk.port.side': 'EAST' } },
      ],
    };
  });
  const elkEdges: ElkExtendedEdge[] = edges.map((edge) => ({
    id: edge.id,
    sources: [`${edge.source}::out`],
    targets: [`${edge.target}::in`],
  }));
  return { graph: { id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: elkEdges }, edges };
}

export function readLayout(index: GraphIndex, laidOut: ElkNode, edges: FlowEdge[]): LayoutResult {
  const planned = new Map(planNodes(index).map((node) => [node.id, node]));
  const positions = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const child of laidOut.children ?? []) {
    positions.set(child.id, {
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? 0,
      height: child.height ?? 0,
    });
  }
  const nodes: LayoutNode[] = [];
  for (const [id, plan] of planned) {
    const position = positions.get(id);
    if (!position) continue;
    const node: LayoutNode = { id, kind: plan.kind, ...position };
    if (plan.decisionId !== undefined) node.decisionId = plan.decisionId;
    nodes.push(node);
  }
  const routes = new Map<string, Point[]>();
  for (const edge of laidOut.edges ?? []) {
    const section = edge.sections?.[0];
    if (!section) continue;
    routes.set(edge.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
  }
  const layoutEdges: LayoutEdge[] = edges.map((edge) => {
    const points = routes.get(edge.id) ?? straightRoute(positions, edge);
    return { ...edge, points };
  });
  return { nodes, edges: layoutEdges, width: laidOut.width ?? 0, height: laidOut.height ?? 0 };
}

function straightRoute(
  positions: Map<string, { x: number; y: number; width: number; height: number }>,
  edge: FlowEdge,
): Point[] {
  const source = positions.get(edge.source);
  const target = positions.get(edge.target);
  if (!source || !target) return [];
  return [
    { x: source.x + source.width, y: source.y + source.height / 2 },
    { x: target.x, y: target.y + target.height / 2 },
  ];
}

/** An SVG path through orthogonal points with rounded corners. */
export function roundedPath(points: readonly Point[], radius = 10): string {
  if (points.length === 0) return '';
  const clean: Point[] = [];
  for (const point of points) {
    const last = clean[clean.length - 1];
    if (!last || Math.abs(last.x - point.x) > 0.01 || Math.abs(last.y - point.y) > 0.01) {
      clean.push(point);
    }
  }
  const first = clean[0] as Point;
  let d = `M ${first.x} ${first.y}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const prev = clean[i - 1] as Point;
    const curr = clean[i] as Point;
    const next = clean[i + 1] as Point;
    const inLen = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const outLen = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, inLen / 2, outLen / 2);
    if (r < 0.5) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const startX = curr.x - ((curr.x - prev.x) / inLen) * r;
    const startY = curr.y - ((curr.y - prev.y) / inLen) * r;
    const endX = curr.x + ((next.x - curr.x) / outLen) * r;
    const endY = curr.y + ((next.y - curr.y) / outLen) * r;
    d += ` L ${startX} ${startY} Q ${curr.x} ${curr.y} ${endX} ${endY}`;
  }
  const last = clean[clean.length - 1] as Point;
  if (clean.length > 1) d += ` L ${last.x} ${last.y}`;
  return d;
}

/** Look up the decision or option behind a layout node. */
export function entityOf(
  index: GraphIndex,
  id: string,
): { decision?: Decision; option?: Option } {
  const decision = index.decisions.get(id);
  if (decision) return { decision };
  const option = index.options.get(id);
  if (option) return { option };
  return {};
}
