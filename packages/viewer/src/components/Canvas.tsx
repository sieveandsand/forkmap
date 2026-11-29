import { FEATURE_NODE_ID, type GraphIndex } from '@forkmap/core';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
  type ReactFlowInstance,
} from '@xyflow/react';
import { Focus, Link2, Maximize, Minus, Plus } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import {
  rimPoint,
  sidePort,
  type Box,
  type LayoutNode,
  type LayoutResult,
  type Tilt,
} from '../model/layout';
import { isNavigationKey, navigationTarget, type IsShown } from '../model/navigation';
import { activeConstraintSources, arrangedLayout, useViewer } from '../state/store';
import {
  EdgeMarkers,
  edgeTypes,
  type ConstraintEdgeType,
  type RouteEdgeType,
} from './edges/RouteEdge';
import { activateNode } from './nodes/activate';
import { nodeTypes } from './nodes/nodes';
import { IconButton, Tooltip } from './ui/primitives';

/** Below this zoom card text stops being comfortable to read. */
const READABLE_ZOOM = 0.8;

let flowApi: ReactFlowInstance | null = null;
let canvasElement: HTMLElement | null = null;

/** Whether a decision's card is on screen, rather than tucked behind another in its deck. */
export function shownCards(): IsShown {
  const nodes = arrangedLayout(useViewer.getState())?.nodes ?? [];
  const shown = new Set(nodes.map((node) => node.id));
  return (decisionId) => shown.has(decisionId);
}

/**
 * Pan so a node is visible (centring it when `center`), keeping the current zoom. A decision or
 * option tucked behind another card reveals the card it is tucked behind instead.
 */
export function revealNode(id: string, options: { center?: boolean; focus?: boolean } = {}): void {
  const state = useViewer.getState();
  const layout = arrangedLayout(state);
  if (!layout || !state.index) return;
  const decision = state.index.decisionOf.get(id) ?? id;
  const node =
    layout.nodes.find((n) => n.id === id) ?? layout.nodes.find((n) => n.tucked?.includes(decision));
  if (!flowApi || !node || !canvasElement) return;
  const { x, y, zoom } = flowApi.getViewport();
  const rect = canvasElement.getBoundingClientRect();
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const margin = 80;
  const outside =
    node.x * zoom + x < margin ||
    (node.x + node.width) * zoom + x > rect.width - margin ||
    node.y * zoom + y < margin ||
    (node.y + node.height) * zoom + y > rect.height - margin;
  if (options.center || outside) {
    const targetZoom = options.center ? Math.max(zoom, 0.85) : zoom;
    void flowApi.setViewport(
      {
        x: rect.width / 2 - cx * targetZoom,
        y: rect.height / 2 - cy * targetZoom,
        zoom: targetZoom,
      },
      { duration: 320 },
    );
  }
  if (options.focus) {
    const element = canvasElement.querySelector<HTMLElement>(
      `[data-fm-node="${CSS.escape(node.id)}"]`,
    );
    element?.focus({ preventScroll: true });
  }
}

/**
 * The default framing: the whole graph when it fits at a readable zoom, otherwise the start of
 * the flow at a readable zoom (the minimap and "Fit all" give the overview).
 */
function readableView(layout: LayoutResult, width: number, height: number) {
  const fit = Math.min(width / layout.width, height / layout.height) * 0.94;
  if (fit >= READABLE_ZOOM) return null;
  const zoom = READABLE_ZOOM;
  const feature = layout.nodes.find((n) => n.id === FEATURE_NODE_ID);
  const left = feature?.x ?? 0;
  const x = 32 - left * zoom;
  // Frame vertically on what is actually in view: centred if it fits, else from its top.
  const right = left + (width - 32) / zoom;
  const visible = layout.nodes.filter((n) => n.kind !== 'option' && n.x < right);
  const top = Math.min(...visible.map((n) => n.y));
  const bottom = Math.max(...visible.map((n) => n.y + n.height));
  const pad = 28;
  const extent = (bottom - top) * zoom;
  const y = extent + pad * 2 <= height ? (height - extent) / 2 - top * zoom : pad - top * zoom;
  return { x, y, zoom };
}

/** Frame the graph readably: everything if it fits legibly, else the start of the flow. */
export function frameGraph(duration = 360): void {
  const layout = arrangedLayout(useViewer.getState());
  if (!flowApi || !canvasElement || !layout) return;
  const rect = canvasElement.getBoundingClientRect();
  const view = readableView(layout, rect.width, rect.height);
  if (view) void flowApi.setViewport(view, { duration });
  else void flowApi.fitView({ padding: 0.08, maxZoom: 1, duration });
}

/** Shrink to show the whole graph, however small. */
export function fitAll(): void {
  void flowApi?.fitView({ padding: 0.06, duration: 360 });
}

function ZoomControls() {
  const { zoomIn, zoomOut } = useReactFlow();
  const { zoom } = useViewport();
  const showConstraints = useViewer((s) => s.showConstraints);
  const setShowConstraints = useViewer((s) => s.setShowConstraints);
  return (
    <div className="zoom-controls" role="toolbar" aria-label="Zoom">
      <Tooltip content="Zoom out  −" side="top">
        <IconButton label="Zoom out" onClick={() => void zoomOut({ duration: 160 })}>
          <Minus size={15} />
        </IconButton>
      </Tooltip>
      <span className="zoom-value" aria-live="polite">
        {Math.round(zoom * 100)}%
      </span>
      <Tooltip content="Zoom in  +" side="top">
        <IconButton label="Zoom in" onClick={() => void zoomIn({ duration: 160 })}>
          <Plus size={15} />
        </IconButton>
      </Tooltip>
      <span className="zoom-divider" aria-hidden />
      <Tooltip content="Readable view  F" side="top">
        <IconButton label="Readable view" onClick={() => frameGraph()}>
          <Focus size={14} />
        </IconButton>
      </Tooltip>
      <Tooltip content="Fit whole graph  Shift F" side="top">
        <IconButton label="Fit whole graph" onClick={fitAll}>
          <Maximize size={14} />
        </IconButton>
      </Tooltip>
      <span className="zoom-divider" aria-hidden />
      <Tooltip content="Show all constraints  L" side="top">
        <IconButton
          label="Show all constraints"
          active={showConstraints}
          onClick={() => setShowConstraints(!showConstraints)}
        >
          <Link2 size={14} />
        </IconButton>
      </Tooltip>
    </div>
  );
}

const PORT_GAP = 7;

/** Where a constraint link can end: an option's card, or the rim of the card it is tucked behind. */
interface LinkEnd extends Box {
  id: string;
  tilt?: Tilt;
  /** A rim shows only beyond its front card's right edge, so links meet it from the right. */
  rim?: boolean;
}

/** Where a constraint link leaves its source and enters its target. */
function constraintEnds(a: LinkEnd, b: LinkEnd) {
  const aLeft = sidePort(a, 'left');
  const aRight = sidePort(a, 'right');
  const bLeft = sidePort(b, 'left');
  const bRight = sidePort(b, 'right');
  const enterLeft = !b.rim && aRight.x <= bLeft.x;
  const leaveLeft = !a.rim && bRight.x <= aLeft.x;
  const start = leaveLeft ? aLeft : aRight;
  const end = enterLeft ? bLeft : bRight;
  return {
    sx: start.x + (leaveLeft ? -PORT_GAP : PORT_GAP),
    sy: start.y,
    tx: end.x + (enterLeft ? -PORT_GAP : PORT_GAP),
    ty: end.y,
    side: enterLeft || leaveLeft ? 'facing' : 'right',
  } as const;
}

/**
 * The requires/excludes links to draw: every one, or those touching the given options. A link to
 * an option on a tucked card ends at that card's rim, where its unlock lines end too.
 */
export function constraintLinks(
  nodes: readonly LayoutNode[],
  index: GraphIndex,
  sources: ReadonlySet<string> | 'all',
): ConstraintEdgeType[] {
  const ends = new Map<string, LinkEnd>(nodes.map((n) => [n.id, n]));
  for (const front of nodes) {
    front.tucked?.forEach((decisionId, rim) => {
      const end: LinkEnd = {
        id: front.id,
        ...rimPoint(front, rim),
        width: 0,
        height: 0,
        rim: true,
      };
      for (const option of index.decisions.get(decisionId)?.options ?? []) ends.set(option.id, end);
    });
  }
  const out: ConstraintEdgeType[] = [];
  index.constraints.forEach((constraint, ci) => {
    for (const target of constraint.to) {
      if (sources !== 'all' && !sources.has(constraint.from) && !sources.has(target)) continue;
      const a = ends.get(constraint.from);
      const b = ends.get(target);
      if (!a || !b) continue;
      out.push({
        id: `constraint:${constraint.id ?? ci}:${target}`,
        ariaLabel: a.rim || b.rim ? `Edge from ${constraint.from} to ${target}` : undefined,
        source: a.id,
        target: b.id,
        type: 'constraint',
        zIndex: 1000,
        selectable: false,
        focusable: false,
        data: { kind: constraint.kind, reason: constraint.reason, ...constraintEnds(a, b) },
      });
    }
  });
  return out;
}

/**
 * Routes in paint order. Highlighted routes go last so shared trunks show their colour, and Only-if
 * routes go above the plain ones so their dashes stay readable where they cross. An Only-if card's
 * dashed unlock line is drawn only from the option picked on a shown path, or hovered; the
 * "Unlocks" tag on the other options says the rest.
 */
export function paintedRoutes<
  E extends { id: string; source: string; data?: { unlocks: boolean } },
>(
  routes: readonly E[],
  path: ReadonlySet<string>,
  b: ReadonlySet<string> | null,
  hovered: string | null,
): E[] {
  const rest: E[] = [];
  const unlock: E[] = [];
  const onB: E[] = [];
  const onPath: E[] = [];
  for (const route of routes) {
    if (path.has(route.id)) onPath.push(route);
    else if (b?.has(route.id)) onB.push(route);
    else if (route.data?.unlocks) {
      if (route.source === hovered) unlock.push(route);
    } else rest.push(route);
  }
  return [...rest, ...unlock, ...onB, ...onPath];
}

export function Canvas() {
  const layout = useViewer(arrangedLayout);
  const index = useViewer((s) => s.index);
  const generation = useViewer((s) => s.graphGeneration);
  const pathEdges = useViewer((s) => s.path.edges);
  const bEdges = useViewer((s) => s.bPath.edges);
  const comparing = useViewer((s) => s.compareB !== null);
  const theme = useViewer((s) => s.theme);
  const wrapper = useRef<HTMLDivElement>(null);
  const api = useReactFlow();

  useEffect(() => {
    flowApi = api;
    canvasElement = wrapper.current;
    return () => {
      flowApi = null;
      canvasElement = null;
    };
  }, [api]);

  // Picks that leave the same cards on screen keep the same nodes, so cards do not all re-render.
  const layoutNodes = layout?.nodes;
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !wrapper.current?.contains(active)) return;
    const id = active.dataset.fmNode;
    if (!id) return;
    const previous = api.getNode(id)?.position;
    const next = layoutNodes?.find((node) => node.id === id);
    if (previous && (previous.x !== next?.x || previous.y !== next?.y)) {
      revealNode(id, { focus: true });
    }
  }, [api, layoutNodes]);

  const nodes = useMemo<Node[]>(
    () =>
      (layoutNodes ?? []).map((node) => ({
        id: node.id,
        type: node.kind,
        position: { x: node.x, y: node.y },
        width: node.width,
        height: node.height,
        // Fanned cards sit behind the front cards, so they slide out from under them.
        zIndex: (node.depth === undefined ? 2 : 0) + (node.kind === 'option' ? 1 : 0),
        data: {
          scale: node.scale,
          depth: node.depth,
          from: node.from,
          deck: node.deck,
          tucked: node.tucked,
          origin: node.tilt && {
            x: node.tilt.origin.x - node.x,
            y: node.tilt.origin.y - node.y,
          },
        },
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
      })),
    [layoutNodes],
  );

  const baseEdges = useMemo<RouteEdgeType[]>(
    () =>
      (layout?.edges ?? []).map((edge) => ({
        id: edge.id,
        ariaLabel: edge.tucked ? `Edge from ${edge.source} to ${edge.target}` : undefined,
        source: edge.source,
        // An edge into a tucked card ends at the card it is tucked behind.
        target: edge.tucked ?? edge.target,
        type: 'route',
        data: { d: edge.d, unlocks: edge.unlocks, tucked: edge.tucked !== undefined },
        selectable: false,
        focusable: false,
      })),
    [layout],
  );

  const constraintSources = useViewer((s) => {
    const sources = activeConstraintSources(s);
    return sources === 'all' ? 'all' : [...sources].sort().join('|');
  });
  const constraintEdges = useMemo<ConstraintEdgeType[]>(() => {
    if (!layoutNodes || !index || constraintSources === '') return [];
    const sources = constraintSources === 'all' ? 'all' : new Set(constraintSources.split('|'));
    return constraintLinks(layoutNodes, index, sources);
  }, [layoutNodes, index, constraintSources]);

  const hovered = useViewer((s) => s.hovered);
  // Paint order is array order: constraint links go above every route.
  const edges = useMemo<Edge[]>(
    () => [
      ...paintedRoutes(baseEdges, pathEdges, comparing ? bEdges : null, hovered),
      ...constraintEdges,
    ],
    [baseEdges, pathEdges, bEdges, comparing, constraintEdges, hovered],
  );

  useEffect(() => {
    if (!layout || !wrapper.current) return;
    const frame = requestAnimationFrame(() => frameGraph(0));
    return () => cancelAnimationFrame(frame);
    // Only re-frame when a different graph arrives, not on live reloads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [generation, api]);

  const onNodeClick = useCallback((_: unknown, node: Node) => activateNode(node.id), []);
  const onNodeMouseEnter = useCallback((_: unknown, node: Node) => {
    if (node.type === 'option') useViewer.getState().setHovered(node.id);
  }, []);
  const onNodeMouseLeave = useCallback(() => useViewer.getState().setHovered(null), []);

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLDivElement>) => {
    if (!isNavigationKey(event.key)) return;
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const active = document.activeElement as HTMLElement | null;
    const id = active?.dataset.fmNode;
    const index = useViewer.getState().index;
    if (!id || !index) return;
    event.preventDefault();
    const next = navigationTarget(index, id, event.key, shownCards());
    if (next) revealNode(next, { focus: true });
  }, []);

  // Track the focused node so its decision column can show which decision the arrows act on.
  const onFocus = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const visible = target.matches(':focus-visible');
    useViewer.getState().setFocused(visible ? (target.dataset.fmNode ?? null) : null);
  }, []);
  const onBlur = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget as HTMLElement | null;
    if (!next?.dataset.fmNode) useViewer.getState().setFocused(null);
  }, []);

  const pathNodes = useViewer((s) => s.path.nodes);
  const bNodes = useViewer((s) => s.bPath.nodes);
  // A new function identity whenever a path changes makes the minimap repaint.
  const minimapColor = useCallback(
    (node: Node) => {
      if (node.type === 'decision') return 'var(--minimap-group)';
      if (pathNodes.has(node.id)) return 'var(--accent)';
      if (comparing && bNodes.has(node.id)) return 'var(--b)';
      return node.type === 'feature' ? 'var(--minimap-decision)' : 'var(--minimap-node)';
    },
    [pathNodes, bNodes, comparing],
  );

  return (
    <div className="canvas" ref={wrapper} onKeyDown={onKeyDown} onFocus={onFocus} onBlur={onBlur}>
      <EdgeMarkers />
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={onNodeClick}
        onNodeMouseEnter={onNodeMouseEnter}
        onNodeMouseLeave={onNodeMouseLeave}
        colorMode={theme}
        minZoom={0.08}
        maxZoom={2}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        panOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        deleteKeyCode={null}
        selectionKeyCode={null}
        multiSelectionKeyCode={null}
        proOptions={{ hideAttribution: true }}
        aria-label="Decision graph"
      >
        <Background variant={BackgroundVariant.Dots} gap={22} size={1.2} color="var(--grid)" />
        <MiniMap
          className="minimap"
          style={{ width: 168, height: 112 }}
          pannable
          zoomable
          nodeColor={minimapColor}
          nodeStrokeWidth={0}
          nodeBorderRadius={6}
          maskColor="var(--minimap-mask)"
          ariaLabel="Minimap"
        />
        <ZoomControls />
      </ReactFlow>
    </div>
  );
}
