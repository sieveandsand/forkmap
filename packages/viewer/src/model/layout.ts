import {
  activeDecisions,
  END_NODE_ID,
  FEATURE_NODE_ID,
  flowEdgeId,
  flowEdges,
  isDecisionActive,
  type Decision,
  type FlowEdge,
  type GraphIndex,
} from '@forkmap/core';
import type { ElkExtendedEdge, ElkNode, ElkPort } from 'elkjs/lib/elk-api.js';

/*
 * Layout model. Each decision is a card ("group") with its options stacked inside. Every top-level
 * decision owns one column, and the conditional ("Only if") decisions it unlocks form a deck behind
 * it, so a column always relates to a single decision. ELK lays out the columns once per graph,
 * using each column's front card. Which deck cards are drawn depends on the universe, so the deck is
 * arranged afterwards: cards whose decision applies are pushed back and fanned out to the back right
 * of the front card, drawn in perspective, and the rest stay tucked behind it with only their rims
 * showing. All sizes are fixed so layout never has to measure the DOM.
 */

export type NodeKind = 'feature' | 'decision' | 'option' | 'end';

export const FEATURE_SIZE = { width: 280, height: 132 };
export const END_SIZE = { width: 320, height: 216 };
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

export const DECK = {
  /** Perspective distance the fanned cards are seen from, in px (the canvas uses the same). */
  perspective: 1300,
  /** How far back each fanned card sits, per step; sets how much smaller it is drawn. */
  fanDepth: 150,
  minScale: 0.8,
  /** How much each fanned card is turned toward the front card, in degrees about its left edge. */
  tilt: -9,
  /** How much higher each fanned card sits than the one before, so edges pass above them. */
  rise: 60,
  /** Room between one fanned card and the next, besides the lanes. */
  fanGap: 14,
  /** How far each tucked card's rim shows beyond the front card's top and right edges. */
  peek: 9,
  /** Tucked cards drawn behind a card; more still count but share the last rim. */
  maxPeek: 3,
  /** Where Only-if edges meet the rims of tucked cards, below the front card's top. */
  rimY: 22,
};

/** Edges inside a deck run along lanes beside the cards: the first lane's offset and the spacing. */
const LANE = {
  first: 14,
  step: 9,
  /** How close to its corner a later turn stays, so routes clear the cards they pass. */
  radius: 26,
  /** How far along its lane the first turn out of the source card may sweep. */
  sweep: 140,
};

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** How a fanned card is turned: about the vertical line through `origin`, in canvas coordinates. */
export interface Tilt {
  origin: Point;
}

export interface LayoutNode extends Box {
  id: string;
  kind: NodeKind;
  decisionId?: string;
  /** Below 1 for a fanned card (and its options): drawn smaller to sit further back. */
  scale?: number;
  /** For a fanned card and its options: how many steps back it sits, from 1. */
  depth?: number;
  /** For a fanned card and its options: the turn the canvas draws it with. */
  tilt?: Tilt;
  /** For a fanned card: its offset from where it is tucked, so it can slide out from there. */
  from?: Point;
  /** A front card with Only-if decisions behind it. */
  deck?: boolean;
  /** Decisions tucked behind this front card, still hidden because they do not apply. */
  tucked?: string[];
}

export interface LayoutEdge extends FlowEdge {
  /** Start, control and end points of the route (for tests and hit checks). */
  points: Point[];
  /** SVG path data from the source card to the target card's port. */
  d: string;
  /** The target is tucked behind this card, so the edge ends at the rim it shows. */
  tucked?: string;
}

/** What ELK decided, once per graph: where each column and the feature and end cards sit. */
export interface BaseLayout {
  /** Top-left of each column's front card, keyed by its top-level decision. */
  columns: Record<string, Point>;
  feature: Box | null;
  end: Box | null;
  /** Routes ELK found for edges leaving the feature or a front card. */
  routes: Record<string, Point[]>;
  /** Every edge the canvas may draw. */
  edges: FlowEdge[];
}

/** The laid-out graph for one set of applicable decisions: what the canvas draws. */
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
const PADDING = 48;

const inPort = (id: string) => `${id}::in`;
const outPort = (id: string) => `${id}::out`;
const deckPort = (id: string) => `${id}::deck`;

export function unlockedDecisions(index: GraphIndex, optionId: string): Decision[] {
  const owner = index.decisionOf.get(optionId);
  if (owner === undefined || index.options.get(optionId)?.status === 'pruned') return [];
  const children = (index.childrenOf.get(owner) ?? [])
    .map((id) => index.decisions.get(id)!)
    .filter((child) => child.appliesWhen?.includes(optionId));
  if (children.length === 0) return children;
  let decision = index.decisions.get(owner)!;
  while (decision.appliesWhen) {
    if (!decision.appliesWhen.some((id) => index.options.get(id)!.status !== 'pruned')) return [];
    decision = index.decisions.get(index.parentOf.get(decision.id)!)!;
  }
  return children;
}

/** Edges drawn on the canvas: everything except decision → option, which the group draws itself. */
function drawnEdges(index: GraphIndex): FlowEdge[] {
  const edges = flowEdges(index).filter((edge) => edge.kind !== 'branch' && !edge.unlocks);
  for (const source of index.options.keys()) {
    for (const { id: target } of unlockedDecisions(index, source)) {
      edges.push({
        id: flowEdgeId(source, target),
        source,
        target,
        kind: 'continue',
        unlocks: true,
      });
    }
  }
  return edges;
}

/** Columns in flow order: each top-level decision followed by the conditional ones behind it. */
export function decisionColumns(index: GraphIndex): string[][] {
  const columns: string[][] = [];
  for (const decisionId of index.sequence) {
    if (!index.parentOf.has(decisionId)) columns.push([]);
    columns.at(-1)!.push(decisionId);
  }
  return columns;
}

/** The column (top-level decision) each decision and option sits in. */
function columnOf(index: GraphIndex): Map<string, string> {
  const of = new Map<string, string>();
  for (const column of decisionColumns(index)) {
    const root = column[0] as string;
    for (const decisionId of column) {
      of.set(decisionId, root);
      for (const option of index.decisions.get(decisionId)?.options ?? []) of.set(option.id, root);
    }
  }
  return of;
}

/**
 * Conditional decisions that apply under any of the given choices: the cards fanned out of their
 * deck. Everything else behind a front card stays tucked away.
 */
export function revealedDecisions(index: GraphIndex, ...choices: Choices[]): Set<string> {
  const revealed = new Set<string>();
  for (const decisionId of index.sequence) {
    if (!index.parentOf.has(decisionId)) continue;
    if (choices.some((c) => isDecisionActive(index, decisionId, c))) revealed.add(decisionId);
  }
  return revealed;
}

/**
 * ELK sees one node per column, sized to its front card. Edges leaving a deck card are given to
 * ELK from a single port at the bottom of the front card, so columns still layer in flow order;
 * those routes are discarded because the deck is arranged later.
 */
export function buildElkGraph(index: GraphIndex): { graph: ElkNode; edges: FlowEdge[] } {
  const edges = drawnEdges(index);
  const column = columnOf(index);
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
  for (const stack of decisionColumns(index)) {
    const front = index.decisions.get(stack[0] as string) as Decision;
    const height = groupHeight(front);
    const ports: ElkPort[] = [
      { id: inPort(front.id), x: 0, y: GROUP.portY, width: 0, height: 0 },
      ...front.options.map((option, i) => ({
        id: outPort(option.id),
        x: GROUP_WIDTH,
        y: optionOffset(front, i) + OPTION_SIZE.height / 2,
        width: 0,
        height: 0,
      })),
    ];
    if (stack.length > 1) {
      ports.push({ id: deckPort(front.id), x: GROUP_WIDTH, y: height, width: 0, height: 0 });
    }
    children.push({
      id: front.id,
      width: GROUP_WIDTH,
      height,
      layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
      ports,
    });
  }
  children.push({
    id: END_NODE_ID,
    ...END_SIZE,
    layoutOptions: { 'elk.portConstraints': 'FIXED_POS' },
    ports: [{ id: inPort(END_NODE_ID), x: 0, y: END_SIZE.height / 2, width: 0, height: 0 }],
  });

  const elkEdges = new Map<string, ElkExtendedEdge>();
  for (const edge of edges) {
    const from = edge.source === FEATURE_NODE_ID ? FEATURE_NODE_ID : column.get(edge.source);
    const to = edge.target === END_NODE_ID ? END_NODE_ID : column.get(edge.target);
    if (from === undefined || to === undefined || from === to) continue;
    const fromFront = from === FEATURE_NODE_ID || index.decisionOf.get(edge.source) === from;
    const id = fromFront ? edge.id : `deck:${from}->${edge.target}`;
    elkEdges.set(id, {
      id,
      sources: [fromFront ? outPort(edge.source) : deckPort(from)],
      targets: [inPort(edge.target)],
    });
  }
  return {
    graph: { id: 'root', layoutOptions: LAYOUT_OPTIONS, children, edges: [...elkEdges.values()] },
    edges,
  };
}

export function readLayout(index: GraphIndex, laidOut: ElkNode, edges: FlowEdge[]): BaseLayout {
  const boxes = new Map<string, Box>();
  for (const child of laidOut.children ?? []) {
    boxes.set(child.id, {
      x: child.x ?? 0,
      y: child.y ?? 0,
      width: child.width ?? 0,
      height: child.height ?? 0,
    });
  }
  const columns: Record<string, Point> = {};
  for (const [root] of decisionColumns(index)) {
    const box = boxes.get(root as string);
    if (box) columns[root as string] = { x: box.x, y: box.y };
  }
  const routes: Record<string, Point[]> = {};
  for (const edge of laidOut.edges ?? []) {
    const section = edge.sections?.[0];
    if (section && !edge.id.startsWith('deck:')) {
      routes[edge.id] = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
    }
  }
  return {
    columns,
    feature: boxes.get(FEATURE_NODE_ID) ?? null,
    end: boxes.get(END_NODE_ID) ?? null,
    routes,
    edges,
  };
}

/** Where incoming edges meet a node: the port at the top left of a card. */
function portOf(node: LayoutNode): Point {
  if (node.kind === 'end') return { x: node.x, y: node.y + node.height / 2 };
  return { x: node.x, y: node.y + GROUP.portY * (node.scale ?? 1) };
}

/** How much a card fanned `step` places back is drawn at: further back is smaller. */
export function fanScale(step: number): number {
  return Math.max(DECK.minScale, DECK.perspective / (DECK.perspective + DECK.fanDepth * step));
}

/**
 * Where a point of a fanned card lands on screen. The card is turned about the vertical line through
 * `tilt.origin` and seen in perspective from in front of that line, so its far side grows or shrinks
 * a little; the canvas draws it with the same transform, so edges meet the card where it is drawn.
 */
export function project(tilt: Tilt | undefined, point: Point): Point {
  if (!tilt) return point;
  const angle = (DECK.tilt * Math.PI) / 180;
  const dx = point.x - tilt.origin.x;
  const z = -dx * Math.sin(angle);
  const k = DECK.perspective / (DECK.perspective - z);
  return {
    x: tilt.origin.x + dx * Math.cos(angle) * k,
    y: tilt.origin.y + (point.y - tilt.origin.y) * k,
  };
}

/** The on-screen right edge of a card, at its widest. */
function rightEdge(card: LayoutNode): number {
  return Math.max(
    project(card.tilt, { x: card.x + card.width, y: card.y }).x,
    project(card.tilt, { x: card.x + card.width, y: card.y + card.height }).x,
  );
}

/** The on-screen bottom of a card, at its lowest. */
function bottomEdge(card: LayoutNode): number {
  return Math.max(
    project(card.tilt, { x: card.x, y: card.y + card.height }).y,
    project(card.tilt, { x: card.x + card.width, y: card.y + card.height }).y,
  );
}

export function sidePort(node: Box & { tilt?: Tilt }, side: 'left' | 'right'): Point {
  return project(node.tilt, {
    x: side === 'right' ? node.x + node.width : node.x,
    y: node.y + node.height / 2,
  });
}

interface Deck {
  root: string;
  front: LayoutNode;
  /** Revealed cards, fanned out to the back right in flow order. */
  fan: LayoutNode[];
  /** Decisions tucked behind the front card. */
  tucked: string[];
  /** x of each lane in the gap between the front card and the fan, by target. */
  lanes: Map<string, number>;
  /** x of the lane that carries edges from the front card past the fan to the next column. */
  exit: number;
}

/**
 * Place every card for one set of revealed decisions. Each column's front card sits where ELK put
 * it. Its revealed Only-if cards fan out to the back right, each a step further back: smaller,
 * higher, and turned a little toward the front card. The rest stay tucked behind the front card
 * with only their rims showing at its top right. Columns after a fan move right to make room.
 */
export function arrangeLayout(
  index: GraphIndex,
  base: BaseLayout,
  revealed: ReadonlySet<string>,
  paths: readonly Choices[],
): LayoutResult {
  const column = columnOf(index);
  const nodes: LayoutNode[] = [];
  const decks: Deck[] = [];
  /** How far each column (and the end card) moved right for the fans before it. */
  const shift = new Map<string, number>();
  let offset = 0;
  if (base.feature) nodes.push({ id: FEATURE_NODE_ID, kind: 'feature', ...base.feature });

  const pushOptions = (decision: Decision, card: LayoutNode) => {
    const scale = card.scale ?? 1;
    decision.options.forEach((option, i) => {
      nodes.push({
        id: option.id,
        kind: 'option',
        decisionId: decision.id,
        x: card.x + GROUP.insetLeft * scale,
        y: card.y + optionOffset(decision, i) * scale,
        width: OPTION_SIZE.width * scale,
        height: OPTION_SIZE.height * scale,
        ...(card.scale === undefined
          ? {}
          : { scale, depth: card.depth, tilt: card.tilt, from: card.from }),
      });
    });
  };

  for (const stack of decisionColumns(index)) {
    const root = stack[0] as string;
    const origin = base.columns[root];
    if (!origin) continue;
    shift.set(root, offset);
    const frontDecision = index.decisions.get(root) as Decision;
    const front: LayoutNode = {
      id: root,
      kind: 'decision',
      x: origin.x + offset,
      y: origin.y,
      width: GROUP_WIDTH,
      height: groupHeight(frontDecision),
    };
    const shown = stack.slice(1).filter((id) => revealed.has(id));
    const tucked = stack.slice(1).filter((id) => !revealed.has(id));
    if (tucked.length > 0) front.tucked = tucked;
    if (stack.length > 1) front.deck = true;
    nodes.push(front);
    pushOptions(frontDecision, front);

    // Lanes between the front card and the fan: innermost for tucked cards, then one per revealed
    // card with the highest port innermost, then the exit lane, so no two routes cross.
    const peek = DECK.peek * Math.min(tucked.length, DECK.maxPeek);
    let laneX = front.x + front.width + peek + LANE.first;
    const lanes = new Map<string, number>();
    for (const id of tucked) lanes.set(id, laneX);
    if (tucked.length > 0) laneX += LANE.step;
    for (const id of [...shown].reverse()) {
      lanes.set(id, laneX);
      laneX += LANE.step;
    }
    const exit = laneX;
    let left = exit + LANE.step + DECK.fanGap;

    const fan: LayoutNode[] = [];
    shown.forEach((decisionId, i) => {
      const step = i + 1;
      const decision = index.decisions.get(decisionId) as Decision;
      const scale = fanScale(step);
      const height = groupHeight(decision) * scale;
      const x = left;
      const y = front.y - DECK.rise * step;
      const card: LayoutNode = {
        id: decisionId,
        kind: 'decision',
        x,
        y,
        width: GROUP_WIDTH * scale,
        height,
        scale,
        depth: step,
        tilt: { origin: { x, y: y + height / 2 } },
        // Where it slides out from: tucked behind the front card's top right.
        from: { x: front.x + front.width - GROUP_WIDTH * scale - x, y: front.y - y },
      };
      fan.push(card);
      nodes.push(card);
      pushOptions(decision, card);
      // Room for this card's two lanes: one up into the cards behind, one down past them.
      left = rightEdge(card) + LANE.step * 3 + DECK.fanGap;
    });
    decks.push({ root, front, fan, tucked, lanes, exit });
    const last = fan.at(-1);
    if (last) offset += rightEdge(last) + DECK.fanGap - (front.x + front.width);
  }
  if (base.end) nodes.push({ id: END_NODE_ID, kind: 'end', ...base.end, x: base.end.x + offset });
  shift.set(END_NODE_ID, offset);

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const deckOf = new Map(decks.map((deck) => [deck.root, deck]));
  const edges: LayoutEdge[] = [];
  for (const edge of base.edges) {
    const source = byId.get(edge.source);
    if (!source) continue;
    const from = column.get(edge.source);
    const deck = from === undefined ? undefined : deckOf.get(from);
    // Out of a fanned card, draw only where the current picks let that option lead.
    if (!edge.unlocks && source.depth !== undefined && !allowedByPicks(index, edge, paths))
      continue;
    const start = sidePort(source, 'right');
    if (deck && column.get(edge.target) === from) {
      const routed = deckRoute(deck, edge, start, byId);
      if (routed) edges.push(routed);
      continue;
    }
    const target = byId.get(edge.target);
    if (!target) continue;
    const end = portOf(target);
    const fanned = deck?.fan.find((card) => card.id === index.decisionOf.get(edge.source));
    const past = deck ? deck.fan.filter((card) => !fanned || card.depth! > fanned.depth!) : [];
    if (deck && past.length > 0) {
      // Run below the fan cards further back, so the edge is never hidden behind one of them.
      const lane = fanned ? rightEdge(fanned) + LANE.step * 2 : deck.exit;
      const below = Math.max(start.y, ...past.map(bottomEdge)) + LANE.first;
      const clear = rightEdge(past.at(-1)!) + LANE.first;
      const points = [
        start,
        { x: lane, y: start.y },
        { x: lane, y: below },
        { x: clear, y: below },
      ];
      edges.push({
        ...edge,
        points: [...points, end],
        d: `${smoothPath(points, LANE.radius, LANE.sweep)} ${curveTo(points.at(-1)!, end)}`,
      });
      continue;
    }
    const route = base.routes[edge.id];
    const dx = shift.get(from ?? '') ?? 0;
    const sameShift = dx === (shift.get(column.get(edge.target) ?? END_NODE_ID) ?? 0);
    if (route && route.length > 0 && !fanned && sameShift) {
      const points = route.map((p) => ({ x: p.x + dx, y: p.y }));
      // Edges leave from the option card itself, not from the group border beside it.
      const lead = source.kind === 'option' ? { x: start.x, y: points[0]!.y } : undefined;
      edges.push({ ...edge, points, d: splinePath(points, lead) });
    } else {
      const points = [start, end];
      edges.push({ ...edge, points, d: splinePath(points) });
    }
  }

  let minY = 0;
  let right = 0;
  let bottom = 0;
  for (const node of nodes) {
    right = Math.max(right, rightEdge(node));
    bottom = Math.max(bottom, bottomEdge(node));
    minY = Math.min(minY, node.y - DECK.peek * Math.min(node.tucked?.length ?? 0, DECK.maxPeek));
  }
  return { nodes, edges, width: right + PADDING, height: bottom + PADDING - Math.min(0, minY) };
}

/**
 * An edge inside a deck. From the front card or a fan card it runs out to a lane on its right, then
 * along to the target: into a revealed card's port from the left, passing above the fan cards in
 * front of it, or back into the rim of a tucked card. Only Only-if edges into tucked cards are drawn:
 * they show which options would reveal something.
 */
function deckRoute(
  deck: Deck,
  edge: FlowEdge,
  start: Point,
  byId: Map<string, LayoutNode>,
): LayoutEdge | undefined {
  const target = byId.get(edge.target);
  const source = byId.get(edge.source);
  const fromFan = deck.fan.find((card) => card.id === source?.decisionId);
  if (!target) {
    const rim = deck.tucked.indexOf(edge.target);
    if (!edge.unlocks || rim === -1) return undefined;
    const lane = deck.lanes.get(edge.target) as number;
    const end = rimPoint(deck.front, rim);
    const points = [start];
    if (fromFan) {
      const right = rightEdge(fromFan) + LANE.step;
      const top =
        project(fromFan.tilt, { x: fromFan.x + fromFan.width, y: fromFan.y }).y - LANE.first;
      points.push({ x: right, y: start.y }, { x: right, y: top }, { x: lane, y: top });
    } else {
      points.push({ x: lane, y: start.y });
    }
    points.push({ x: lane, y: end.y }, end);
    return {
      ...edge,
      points,
      d: smoothPath(points, LANE.radius, LANE.sweep),
      tucked: deck.front.id,
    };
  }
  const end = portOf(target);
  const lane = fromFan ? rightEdge(fromFan) + LANE.step : (deck.lanes.get(edge.target) as number);
  const points = [start, { x: lane, y: start.y }, { x: lane, y: end.y }, end];
  return { ...edge, points, d: smoothPath(points, LANE.radius, LANE.sweep) };
}

/**
 * Where lines meet the rim of the card `rim` places down a front card's tucked list: beyond the
 * front card's right edge, a little lower for each card further back.
 */
export function rimPoint(front: LayoutNode, rim: number): Point {
  return {
    x: front.x + front.width + DECK.peek * Math.min(rim + 1, DECK.maxPeek),
    y: front.y + DECK.rimY + LANE.step * Math.min(rim, DECK.maxPeek - 1),
  };
}

/** The choices of a path the canvas shows: the current universe, and universe B while comparing. */
export type Choices = Readonly<Record<string, string>>;

/**
 * Whether any shown path allows an edge out of an Only-if card: on a path where the card applies,
 * taking the edge's source option, with every other pick unchanged, leads next to its target.
 */
function allowedByPicks(index: GraphIndex, edge: FlowEdge, paths: readonly Choices[]): boolean {
  const decisionId = index.decisionOf.get(edge.source);
  if (decisionId === undefined) return true;
  return paths.some((choices) => {
    if (!isDecisionActive(index, decisionId, choices)) return false;
    const active = activeDecisions(index, { ...choices, [decisionId]: edge.source });
    return (active[active.indexOf(decisionId) + 1] ?? END_NODE_ID) === edge.target;
  });
}

/** A smooth curve on to `end`, leaving and arriving horizontally. */
function curveTo(from: Point, end: Point): string {
  const mid = (from.x + end.x) / 2;
  return `C ${mid} ${from.y} ${mid} ${end.y} ${end.x} ${end.y}`;
}

/**
 * SVG path data for a route through orthogonal waypoints, drawn as one smooth curve like the edges
 * ELK routes. The first turn, out of the source card into its lane, sweeps gently along the lane;
 * later turns stay within `radius` of their corner, so the route still clears the cards it passes.
 * Each turn is a cubic Bézier tangent to both legs, so the curve never kinks.
 */
export function smoothPath(points: readonly Point[], radius: number, sweep: number): string {
  const first = points[0];
  if (!first) return '';
  const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
  const along = (from: Point, to: Point, distance: number): Point => {
    const total = length(from, to) || 1;
    return {
      x: from.x + ((to.x - from.x) / total) * distance,
      y: from.y + ((to.y - from.y) / total) * distance,
    };
  };
  const last = points.length - 1;
  // How far before and after each corner its curve starts and ends.
  const before: number[] = [];
  const after: number[] = [];
  for (let i = 1; i < last; i++) {
    const inLeg = length(points[i - 1] as Point, points[i] as Point);
    const outLeg = length(points[i] as Point, points[i + 1] as Point);
    before[i] = i === 1 ? inLeg : Math.min(radius, inLeg / 2);
    const nextBefore = i + 1 < last ? Math.min(radius, outLeg / 2) : 0;
    after[i] =
      i === 1 ? Math.min(sweep, outLeg - nextBefore) : Math.min(radius, outLeg - nextBefore);
  }
  let d = `M ${first.x} ${first.y}`;
  for (let i = 1; i < last; i++) {
    const corner = points[i] as Point;
    const a = along(corner, points[i - 1] as Point, before[i] as number);
    const b = along(corner, points[i + 1] as Point, after[i] as number);
    // Control points two thirds of the way to the corner: the cubic form of a quadratic bend.
    const c1 = { x: a.x + ((corner.x - a.x) * 2) / 3, y: a.y + ((corner.y - a.y) * 2) / 3 };
    const c2 = { x: b.x + ((corner.x - b.x) * 2) / 3, y: b.y + ((corner.y - b.y) * 2) / 3 };
    d += ` L ${a.x} ${a.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${b.x} ${b.y}`;
  }
  const end = points[last] as Point;
  return `${d} L ${end.x} ${end.y}`;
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
  return `${d} ${curveTo(first, last)}`;
}
