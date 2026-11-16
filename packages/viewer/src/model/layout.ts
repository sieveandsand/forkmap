import {
  END_NODE_ID,
  FEATURE_NODE_ID,
  flowEdges,
  type Decision,
  type FlowEdge,
  type GraphIndex,
} from '@forkmap/core';
import type { ElkExtendedEdge, ElkNode } from 'elkjs/lib/elk-api.js';

/*
 * Layout model. Each decision is a column card ("group") with its options stacked inside, so a
 * universe reads left to right as one highlighted option per column. ELK lays out the groups and
 * routes edges from each option's port to the next decision; options are then placed inside their
 * group at fixed offsets. All sizes are fixed so layout never has to measure the DOM.
 */

export type NodeKind = 'feature' | 'decision' | 'option' | 'end';

export const FEATURE_SIZE = { width: 280, height: 132 };
export const END_SIZE = { width: 212, height: 60 };
export const OPTION_SIZE = { width: 240, height: 88 };
export const GROUP = {
  insetLeft: 26,
  insetRight: 12,
  paddingBottom: 14,
  optionGap: 14,
  /** Where incoming edges meet the group, and where the inner guide starts. */
  portY: 41,
  /** x of the inner guide line that connects the port to each option. */
  guideX: 13,
  titleCharsPerLine: 30,
};
export const GROUP_WIDTH = GROUP.insetLeft + OPTION_SIZE.width + GROUP.insetRight;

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
  /** Start, control and end points as ELK routed them (for tests and hit checks). */
  points: Point[];
  /** SVG path data: a smooth spline from the source card to the target column's port. */
  d: string;
}

export interface LayoutResult {
  nodes: LayoutNode[];
  edges: LayoutEdge[];
  width: number;
  height: number;
}

/** Header height grows with the title: one or two lines. */
export function groupHeaderHeight(decision: Decision): number {
  const lines = decision.title.length > GROUP.titleCharsPerLine ? 2 : 1;
  return 62 + 18 * lines;
}

/** Offset of an option card's top edge inside its group. */
export function optionOffset(decision: Decision, position: number): number {
  return groupHeaderHeight(decision) + position * (OPTION_SIZE.height + GROUP.optionGap);
}

export function groupHeight(decision: Decision): number {
  const n = decision.options.length;
  return (
    groupHeaderHeight(decision) +
    n * OPTION_SIZE.height +
    (n - 1) * GROUP.optionGap +
    GROUP.paddingBottom
  );
}

const LAYOUT_OPTIONS: Record<string, string> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.edgeRouting': 'SPLINES',
  'elk.layered.edgeRouting.splines.mode': 'CONSERVATIVE',
  'elk.layered.nodePlacement.strategy': 'SIMPLE',
  'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
  // Generous gaps so each option's edge into the next decision stays visible on its own.
  'elk.layered.spacing.nodeNodeBetweenLayers': '150',
  'elk.layered.spacing.edgeNodeBetweenLayers': '36',
  'elk.spacing.nodeNode': '64',
  'elk.spacing.edgeNode': '28',
  'elk.spacing.edgeEdge': '14',
  'elk.padding': '[top=48,left=48,bottom=48,right=48]',
};

const inPort = (id: string) => `${id}::in`;
const outPort = (id: string) => `${id}::out`;

/** Edges drawn on the canvas: everything except decision → option, which the group draws itself. */
export function drawnEdges(index: GraphIndex): FlowEdge[] {
  return flowEdges(index).filter((edge) => edge.kind !== 'branch');
}

export function buildElkGraph(index: GraphIndex): { graph: ElkNode; edges: FlowEdge[] } {
  const edges = drawnEdges(index);
  const children: ElkNode[] = [
    {
      id: FEATURE_NODE_ID,
      ...FEATURE_SIZE,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: [
        {
          id: outPort(FEATURE_NODE_ID),
          x: FEATURE_SIZE.width,
          y: GROUP.portY,
          width: 0,
          height: 0,
        },
      ],
    },
  ];
  for (const decisionId of index.sequence) {
    const decision = index.decisions.get(decisionId) as Decision;
    children.push({
      id: decisionId,
      width: GROUP_WIDTH,
      height: groupHeight(decision),
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports: [
        { id: inPort(decisionId), x: 0, y: GROUP.portY, width: 0, height: 0 },
        ...decision.options.map((option, i) => ({
          id: outPort(option.id),
          x: GROUP_WIDTH,
          y: optionOffset(decision, i) + OPTION_SIZE.height / 2,
          width: 0,
          height: 0,
        })),
      ],
    });
  }
  children.push({
    id: END_NODE_ID,
    ...END_SIZE,
    layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
    ports: [{ id: inPort(END_NODE_ID), x: 0, y: END_SIZE.height / 2, width: 0, height: 0 }],
  });

  const elkEdges: ElkExtendedEdge[] = edges.map((edge) => ({
    id: edge.id,
    sources: [outPort(edge.source)],
    targets: [inPort(edge.target)],
  }));
  return { graph: { id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: elkEdges }, edges };
}

export function readLayout(index: GraphIndex, laidOut: ElkNode, edges: FlowEdge[]): LayoutResult {
  const boxes = new Map<string, { x: number; y: number; width: number; height: number }>();
  for (const child of laidOut.children ?? []) {
    boxes.set(child.id, {
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? 0,
      height: child.height ?? 0,
    });
  }
  const nodes: LayoutNode[] = [];
  const feature = boxes.get(FEATURE_NODE_ID);
  if (feature) nodes.push({ id: FEATURE_NODE_ID, kind: 'feature', ...feature });
  for (const decisionId of index.sequence) {
    const decision = index.decisions.get(decisionId) as Decision;
    const group = boxes.get(decisionId);
    if (!group) continue;
    nodes.push({ id: decisionId, kind: 'decision', ...group });
    decision.options.forEach((option, i) => {
      nodes.push({
        id: option.id,
        kind: 'option',
        decisionId,
        x: group.x + GROUP.insetLeft,
        y: group.y + optionOffset(decision, i),
        ...OPTION_SIZE,
      });
    });
  }
  const end = boxes.get(END_NODE_ID);
  if (end) nodes.push({ id: END_NODE_ID, kind: 'end', ...end });

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const routes = new Map<string, Point[]>();
  for (const edge of laidOut.edges ?? []) {
    const section = edge.sections?.[0];
    if (section) {
      routes.set(edge.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
    }
  }
  const layoutEdges: LayoutEdge[] = edges.map((edge) => {
    const points = routes.get(edge.id) ?? [];
    const source = byId.get(edge.source);
    // Edges leave from the option card itself, not from the group border beside it.
    const lead =
      source?.kind === 'option' && points[0]
        ? { x: source.x + source.width, y: points[0].y }
        : undefined;
    return { ...edge, points, d: splinePath(points, lead) };
  });
  return { nodes, edges: layoutEdges, width: laidOut.width ?? 0, height: laidOut.height ?? 0 };
}

/**
 * SVG path data for an ELK spline route: the start point followed by cubic Bézier control
 * points in groups of three. Falls back to a smooth curve between the ends otherwise.
 */
export function splinePath(points: readonly Point[], lead?: Point): string {
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return '';
  let d = lead ? `M ${lead.x} ${lead.y} L ${first.x} ${first.y}` : `M ${first.x} ${first.y}`;
  const rest = points.slice(1);
  if (rest.length > 0 && rest.length % 3 === 0) {
    for (let i = 0; i < rest.length; i += 3) {
      const [c1, c2, end] = [rest[i], rest[i + 1], rest[i + 2]] as [Point, Point, Point];
      d += ` C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`;
    }
    return d;
  }
  const mid = (first.x + last.x) / 2;
  return `${d} C ${mid} ${first.y} ${mid} ${last.y} ${last.x} ${last.y}`;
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
