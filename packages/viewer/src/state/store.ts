import {
  activeDecisions,
  flowEdgeId,
  indexGraph,
  solveUniverse,
  universeKey,
  universePath,
  type Evidence,
  type ForkGraph,
  type GraphIndex,
  type GraphPayload,
  type SolveResult,
  type Universe,
} from '@forkmap/core';
import { create } from 'zustand';
import { analyze } from '../model/analyze-client';
import type { RankingSummary } from '../model/analysis';
import {
  arrangeLayout,
  revealedDecisions,
  unlockedDecisions,
  type BaseLayout,
  type Choices,
  type LayoutResult,
} from '../model/layout';

export type Phase = 'boot' | 'empty' | 'loading' | 'invalid' | 'ready' | 'error';
export type GraphOrigin = 'server' | 'example' | 'file';
export type Theme = 'dark' | 'light';
export type SelectionKind = 'feature' | 'decision' | 'option' | 'end';
export interface Selection {
  kind: SelectionKind;
  id: string;
}

interface PathSets {
  nodes: Set<string>;
  edges: Set<string>;
}

const EMPTY_PATH: PathSets = { nodes: new Set(), edges: new Set() };

export interface ViewerState {
  phase: Phase;
  payload: GraphPayload | null;
  origin: GraphOrigin | null;
  loadError: string | null;
  graph: ForkGraph | null;
  index: GraphIndex | null;
  /** Where ELK put each column; {@link arrangedLayout} places the cards for the current paths. */
  layout: BaseLayout | null;
  ranking: RankingSummary | null;
  /** Bumps whenever a new graph (not a live reload) is shown, so the canvas re-fits. */
  graphGeneration: number;

  recommended: Universe | null;
  recommendedKey: string | null;
  picks: Record<string, string>;
  current: SolveResult | null;
  currentKey: string | null;
  path: PathSets;

  compareB: Universe | null;
  bPath: PathSets;

  selection: Selection | null;
  panel: 'detail' | 'compare' | null;
  /** Evidence opened beside the graph and its still-visible selection detail. */
  evidence: Evidence | null;
  railOpen: boolean;
  searchOpen: boolean;
  shortcutsOpen: boolean;
  theme: Theme;
  notice: { id: number; text: string } | null;
  /** Option under the pointer; its constraints are drawn on the canvas. */
  hovered: string | null;
  /** Graph node that has keyboard focus; its decision is the one the arrow keys act on. */
  focused: string | null;
  /** Draw every requires/excludes constraint, not just the hovered or selected option's. */
  showConstraints: boolean;

  showPayload: (payload: GraphPayload, origin: GraphOrigin, options?: { live?: boolean }) => void;
  showEmpty: () => void;
  pick: (optionId: string) => void;
  setUniverse: (universe: Universe) => void;
  resetUniverse: () => void;
  select: (selection: Selection | null) => void;
  openEvidence: (evidence: Evidence) => void;
  closeEvidence: () => void;
  openCompare: (b?: Universe) => void;
  setCompareB: (b: Universe) => void;
  swapCompare: () => void;
  closePanel: () => void;
  setRailOpen: (open: boolean) => void;
  setSearchOpen: (open: boolean) => void;
  setShortcutsOpen: (open: boolean) => void;
  setTheme: (theme: Theme) => void;
  notify: (text: string) => void;
  setHovered: (id: string | null) => void;
  setFocused: (id: string | null) => void;
  setShowConstraints: (show: boolean) => void;
}

function pathOf(index: GraphIndex, universe: Universe): PathSets {
  const path = universePath(index, universe);
  const nodes = new Set(path.nodes);
  const edges = new Set(path.edges);
  for (const decision of activeDecisions(index, universe.choices)) {
    const option = universe.choices[decision];
    if (option === undefined) continue;
    nodes.add(decision);
    nodes.add(option);
    for (const child of unlockedDecisions(index, option)) {
      nodes.add(child.id);
      edges.add(flowEdgeId(option, child.id));
    }
  }
  return { nodes, edges };
}

function solveFor(index: GraphIndex, picks: Record<string, string>) {
  const current = solveUniverse(index, { picks });
  return {
    current,
    currentKey: universeKey(index, current.universe),
    path: pathOf(index, current.universe),
  };
}

/** Keep only picks that still name an option of the same decision. */
function survivingPicks(index: GraphIndex, picks: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [decision, option] of Object.entries(picks)) {
    if (index.decisionOf.get(option) === decision) out[decision] = option;
  }
  return out;
}

function initialTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

let analysisToken = 0;
let noticeId = 0;

export const useViewer = create<ViewerState>()((set, get) => ({
  phase: 'boot',
  payload: null,
  origin: null,
  loadError: null,
  graph: null,
  index: null,
  layout: null,
  ranking: null,
  graphGeneration: 0,
  recommended: null,
  recommendedKey: null,
  picks: {},
  current: null,
  currentKey: null,
  path: EMPTY_PATH,
  compareB: null,
  bPath: EMPTY_PATH,
  selection: null,
  panel: null,
  evidence: null,
  railOpen: typeof window === 'undefined' ? true : window.innerWidth >= 1100,
  searchOpen: false,
  shortcutsOpen: false,
  theme: typeof document === 'undefined' ? 'dark' : initialTheme(),
  notice: null,
  hovered: null,
  focused: null,
  showConstraints: false,

  showPayload: (payload, origin, options = {}) => {
    const token = ++analysisToken;
    if (payload.status === 'invalid') {
      const preserve = options.live === true && origin === 'server' && get().origin === origin;
      set({
        phase: 'invalid',
        payload,
        origin,
        loadError: null,
        graph: preserve ? get().graph : null,
      });
      return;
    }
    const live =
      options.live === true &&
      origin === 'server' &&
      get().origin === origin &&
      get().graph?.id === payload.graph.id;
    if (!live) set({ phase: 'loading', payload, origin, loadError: null });
    const graph = payload.graph;
    analyze(graph).then(
      ({ layout, ranking }) => {
        if (token !== analysisToken) return;
        const index = indexGraph(graph);
        const previous = get();
        const picks = live ? survivingPicks(index, previous.picks) : {};
        const recommended = solveUniverse(index).universe;
        const solved = solveFor(index, picks);
        let compareB: Universe | null = null;
        let bPath = EMPTY_PATH;
        if (live && previous.compareB) {
          compareB = solveUniverse(index, {
            picks: survivingPicks(index, previous.compareB.choices),
          }).universe;
          bPath = pathOf(index, compareB);
        }
        const selection =
          live && previous.selection && stillExists(index, previous.selection)
            ? previous.selection
            : null;
        set({
          phase: 'ready',
          loadError: null,
          payload,
          origin,
          graph: index.graph,
          index,
          layout,
          ranking,
          graphGeneration: live ? previous.graphGeneration : previous.graphGeneration + 1,
          recommended,
          recommendedKey: universeKey(index, recommended),
          picks,
          ...solved,
          compareB,
          bPath,
          selection,
          // Reloaded evidence objects may have changed; do not show a stale explanation.
          evidence: null,
          panel: selection
            ? previous.panel
            : previous.panel === 'compare' && compareB
              ? 'compare'
              : null,
        });
      },
      (error: unknown) => {
        if (token !== analysisToken) return;
        set({ phase: 'error', loadError: error instanceof Error ? error.message : String(error) });
      },
    );
  },

  showEmpty: () => set({ phase: 'empty', payload: null, origin: null, evidence: null }),

  pick: (optionId) => {
    const { index, picks } = get();
    if (!index) return;
    const decision = index.decisionOf.get(optionId);
    const option = index.options.get(optionId);
    if (decision === undefined || !option) return;
    if (option.status === 'pruned') {
      get().notify(`${option.title} is pruned, so no universe can take it.`);
      return;
    }
    const next = { ...picks, [decision]: optionId };
    // Picking inside a conditional decision also picks what unlocks it, up the parent chain.
    const choices = get().current?.universe.choices ?? {};
    let child = decision;
    let parent = index.parentOf.get(child);
    while (parent !== undefined) {
      const unlocking = index.decisions.get(child)?.appliesWhen ?? [];
      const chosen = next[parent] ?? choices[parent];
      if (chosen === undefined || !unlocking.includes(chosen)) {
        const live = unlocking.find((id) => index.options.get(id)?.status !== 'pruned');
        if (live !== undefined) next[parent] = live;
      }
      child = parent;
      parent = index.parentOf.get(child);
    }
    set({ picks: next, ...solveFor(index, next) });
  },

  setUniverse: (universe) => {
    const { index } = get();
    if (!index) return;
    const picks = { ...universe.choices };
    set({ picks, ...solveFor(index, picks) });
  },

  resetUniverse: () => {
    const { index } = get();
    if (!index) return;
    set({ picks: {}, ...solveFor(index, {}) });
  },

  select: (selection) =>
    set({
      selection,
      evidence: null,
      panel: selection ? 'detail' : get().panel === 'detail' ? null : get().panel,
    }),

  openEvidence: (evidence) =>
    set({
      evidence,
      railOpen: typeof window !== 'undefined' && window.innerWidth <= 1350 ? false : get().railOpen,
    }),
  closeEvidence: () => set({ evidence: null }),

  openCompare: (b) => {
    const { index, ranking, current } = get();
    if (!index || !current) return;
    let target = b ?? get().compareB;
    if (!target) {
      const currentKey = universeKey(index, current.universe);
      const candidates = [...(ranking?.topContenders ?? []), ...(ranking?.top ?? [])];
      target = candidates.find((u) => u.key !== currentKey)?.universe ?? current.universe;
    }
    set({ compareB: target, bPath: pathOf(index, target), panel: 'compare', evidence: null });
  },

  setCompareB: (b) => {
    const { index } = get();
    if (!index) return;
    set({ compareB: b, bPath: pathOf(index, b) });
  },

  swapCompare: () => {
    const { index, compareB, current } = get();
    if (!index || !compareB || !current) return;
    const a = current.universe;
    const picks = { ...compareB.choices };
    set({ picks, ...solveFor(index, picks), compareB: a, bPath: pathOf(index, a) });
  },

  closePanel: () =>
    set({ panel: null, selection: null, compareB: null, bPath: EMPTY_PATH, evidence: null }),
  setRailOpen: (railOpen) => set({ railOpen }),
  setSearchOpen: (searchOpen) => set({ searchOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setTheme: (theme) => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('forkmap.theme', theme);
    } catch {
      // Storage can be unavailable (private mode); the theme still applies for this session.
    }
    set({ theme });
  },
  notify: (text) => set({ notice: { id: ++noticeId, text } }),
  setHovered: (hovered) => {
    if (get().hovered !== hovered) set({ hovered });
  },
  setFocused: (focused) => {
    if (get().focused !== focused) set({ focused });
  },
  setShowConstraints: (showConstraints) => set({ showConstraints }),
}));

let arranged: {
  base: BaseLayout;
  index: GraphIndex;
  revealed: string;
  a: Choices | undefined;
  b: Choices | undefined;
  result: LayoutResult;
} | null = null;

/**
 * The cards the canvas draws: each deck shows the conditional decisions that apply on the current
 * path, or on universe B while comparing, and keeps the rest tucked behind; edges out of those
 * cards follow the same picks. Memoised, so selectors get the same object until the paths change,
 * and the same nodes until the revealed cards change.
 */
export function arrangedLayout(state: ViewerState): LayoutResult | null {
  const { layout: base, index } = state;
  if (!base || !index) return null;
  const a = state.current?.universe.choices;
  const b = state.compareB?.choices;
  const prev = arranged?.base === base && arranged.index === index ? arranged : null;
  if (prev && (index.parentOf.size === 0 || (prev.a === a && prev.b === b))) return prev.result;
  const paths = [a, b].filter((choices) => choices !== undefined);
  const revealed = revealedDecisions(index, ...paths);
  const revealedKey = [...revealed].join('|');
  const result = arrangeLayout(index, base, revealed, paths);
  // Cards are placed from the revealed set alone; only the edges follow every pick.
  if (prev?.revealed === revealedKey) result.nodes = prev.result.nodes;
  arranged = { base, index, revealed: revealedKey, a, b, result };
  return result;
}

export type ConstraintMark = 'requires' | 'excludes' | 'source';

/** Options whose constraints are on display: all of them, or the hovered and selected option. */
export function activeConstraintSources(state: ViewerState): Set<string> | 'all' {
  if (state.showConstraints) return 'all';
  const sources = new Set<string>();
  if (state.hovered) sources.add(state.hovered);
  if (state.selection?.kind === 'option') sources.add(state.selection.id);
  return sources;
}

/** How an option relates to the constraints on display, for highlighting it on the canvas. */
export function constraintMark(state: ViewerState, id: string): ConstraintMark | null {
  const index = state.index;
  if (!index || index.constraints.length === 0) return null;
  const sources = activeConstraintSources(state);
  if (sources !== 'all' && sources.size === 0) return null;
  let mark: ConstraintMark | null = null;
  for (const constraint of index.constraints) {
    const fromActive = sources === 'all' || sources.has(constraint.from);
    const toActive = sources !== 'all' && constraint.to.some((t) => sources.has(t));
    if (!fromActive && !toActive) continue;
    if (constraint.from === id) mark ??= 'source';
    if (constraint.to.includes(id)) return constraint.kind;
  }
  return mark;
}

function stillExists(index: GraphIndex, selection: Selection): boolean {
  if (selection.kind === 'option') return index.options.has(selection.id);
  if (selection.kind === 'decision') return index.decisions.has(selection.id);
  return true;
}
