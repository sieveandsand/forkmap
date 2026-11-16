import { END_NODE_ID, FEATURE_NODE_ID } from '@forkmap/core';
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
import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent } from 'react';
import type { LayoutResult } from '../model/layout';
import { activeConstraintSources, useViewer } from '../state/store';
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

/** Pan so a node is visible (centring it when `center`), keeping the current zoom. */
export function revealNode(id: string, options: { center?: boolean; focus?: boolean } = {}): void {
  const layout = useViewer.getState().layout;
  const node = layout?.nodes.find((n) => n.id === id);
  if (!flowApi || !node || !canvasElement) return;
  const { x, y, zoom } = flowApi.getViewport();
  const rect = canvasElement.getBoundingClientRect();
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  const sx = cx * zoom + x;
  const sy = cy * zoom + y;
  const margin = 80;
  const outside =
    node.x * zoom + x < margin ||
    (node.x + node.width) * zoom + x > rect.width - margin ||
    node.y * zoom + y < margin ||
    (node.y + node.height) * zoom + y > rect.height - margin;
  if (options.center || outside) {
    const targetZoom = options.center ? Math.max(zoom, 0.85) : zoom;
    void flowApi.setCenter(cx, cy, { zoom: targetZoom, duration: 320 });
  } else if (sx < 0 || sy < 0) {
    void flowApi.setCenter(cx, cy, { zoom, duration: 320 });
  }
  if (options.focus) {
    const element = canvasElement.querySelector<HTMLElement>(`[data-fm-node="${CSS.escape(id)}"]`);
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
  const layout = useViewer.getState().layout;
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

function neighbor(id: string, key: string): string | undefined {
  const { index, path, current, layout } = useViewer.getState();
  if (!index || !layout || !current) return undefined;
  const pathNodes = [...path.nodes];
  const along = (offset: number) => {
    const at = pathNodes.indexOf(id);
    return at === -1 ? undefined : pathNodes[at + offset];
  };
  const firstEdge = (match: (e: LayoutResult['edges'][number]) => boolean) =>
    layout.edges.find(match);
  if (id === FEATURE_NODE_ID) return key === 'ArrowRight' ? index.sequence[0] : undefined;
  if (id === END_NODE_ID) return key === 'ArrowLeft' ? along(-1) : undefined;
  const decision = index.decisions.get(id);
  if (decision) {
    const position = index.sequence.indexOf(id);
    if (key === 'ArrowUp') return index.sequence[position - 1];
    if (key === 'ArrowDown') return index.sequence[position + 1];
    if (key === 'ArrowRight') return current.universe.choices[id] ?? decision.options[0]?.id;
    if (key === 'ArrowLeft') return along(-1) ?? firstEdge((e) => e.target === id)?.source;
    return undefined;
  }
  const decisionId = index.decisionOf.get(id);
  const owner = decisionId === undefined ? undefined : index.decisions.get(decisionId);
  if (!owner) return undefined;
  const at = owner.options.findIndex((o) => o.id === id);
  if (key === 'ArrowUp') return owner.options[at - 1]?.id;
  if (key === 'ArrowDown') return owner.options[at + 1]?.id;
  if (key === 'ArrowLeft') return owner.id;
  if (key === 'ArrowRight') return along(1) ?? firstEdge((e) => e.source === id)?.target;
  return undefined;
}

const PORT_GAP = 7;

/** Where a constraint link leaves its source card and enters its target card. */
function constraintEnds(a: LayoutResult['nodes'][number], b: LayoutResult['nodes'][number]) {
  const sy = a.y + a.height / 2;
  const ty = b.y + b.height / 2;
  if (b.x >= a.x + a.width) {
    return { sx: a.x + a.width + PORT_GAP, sy, tx: b.x - PORT_GAP, ty, side: 'facing' as const };
  }
  if (b.x + b.width <= a.x) {
    return { sx: a.x - PORT_GAP, sy, tx: b.x + b.width + PORT_GAP, ty, side: 'facing' as const };
  }
  return {
    sx: a.x + a.width + PORT_GAP,
    sy,
    tx: b.x + b.width + PORT_GAP,
    ty,
    side: 'right' as const,
  };
}

export function Canvas() {
  const layout = useViewer((s) => s.layout);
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

  const nodes = useMemo<Node[]>(
    () =>
      (layout?.nodes ?? []).map((node) => ({
        id: node.id,
        type: node.kind,
        position: { x: node.x, y: node.y },
        width: node.width,
        height: node.height,
        zIndex: node.kind === 'option' ? 1 : 0,
        data: {},
        draggable: false,
        selectable: false,
        connectable: false,
        focusable: false,
      })),
    [layout],
  );

  const baseEdges = useMemo<RouteEdgeType[]>(
    () =>
      (layout?.edges ?? []).map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        type: 'route',
        data: {
          d: edge.d,
          kind: edge.kind,
          unlocks: edge.unlocks,
          toPruned: index?.options.get(edge.target)?.status === 'pruned',
        },
        selectable: false,
        focusable: false,
      })),
    [layout, index],
  );

  const constraintSources = useViewer((s) => {
    const sources = activeConstraintSources(s);
    return sources === 'all' ? 'all' : [...sources].sort().join('|');
  });
  const constraintEdges = useMemo<ConstraintEdgeType[]>(() => {
    if (!layout || !index || constraintSources === '') return [];
    const active = constraintSources === 'all' ? null : new Set(constraintSources.split('|'));
    const boxes = new Map(layout.nodes.map((n) => [n.id, n]));
    const out: ConstraintEdgeType[] = [];
    index.constraints.forEach((constraint, ci) => {
      for (const target of constraint.to) {
        if (active && !active.has(constraint.from) && !active.has(target)) continue;
        const a = boxes.get(constraint.from);
        const b = boxes.get(target);
        if (!a || !b) continue;
        out.push({
          id: `constraint:${constraint.id ?? ci}:${target}`,
          source: constraint.from,
          target,
          type: 'constraint',
          zIndex: 1000,
          selectable: false,
          focusable: false,
          data: { kind: constraint.kind, reason: constraint.reason, ...constraintEnds(a, b) },
        });
      }
    });
    return out;
  }, [layout, index, constraintSources]);

  // Paint order is array order: highlighted routes go last so shared trunks show their colour.
  const edges = useMemo<Edge[]>(() => {
    const rest: Edge[] = [];
    const b: Edge[] = [];
    const a: Edge[] = [];
    for (const edge of baseEdges) {
      if (pathEdges.has(edge.id)) a.push(edge);
      else if (comparing && bEdges.has(edge.id)) b.push(edge);
      else rest.push(edge);
    }
    return [...rest, ...b, ...a, ...constraintEdges];
  }, [baseEdges, pathEdges, bEdges, comparing, constraintEdges]);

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
    if (!event.key.startsWith('Arrow')) return;
    const active = document.activeElement as HTMLElement | null;
    const id = active?.dataset.fmNode;
    if (!id) return;
    const next = neighbor(id, event.key);
    event.preventDefault();
    if (next) revealNode(next, { focus: true });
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
    <div className="canvas" ref={wrapper} onKeyDown={onKeyDown}>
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
