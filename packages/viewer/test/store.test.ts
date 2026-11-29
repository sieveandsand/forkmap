import { beforeEach, expect, it, vi } from 'vitest';
import { END_NODE_ID, type Evidence, type GraphPayload } from '@forkmap/core';
import { decision, graph } from '../../core/test/helpers';
import { analyze } from '../src/model/analyze-client';
import { useViewer } from '../src/state/store';
import { summarizePath } from '../src/model/path-summary';

vi.mock('../src/model/analyze-client', () => ({ analyze: vi.fn() }));

const analysis = {
  layout: { columns: {}, feature: null, end: null, routes: {}, edges: [] },
  ranking: {
    total: 2,
    truncated: false,
    ranked: 2,
    approximate: false,
    contenders: 2,
    top: [],
    topContenders: [],
  },
};
const valid = (id = 'test-graph', options = ['a', 'b']): GraphPayload => ({
  status: 'ok',
  graph: graph([decision('d', options)], { id }),
  warnings: [],
  source: { name: 'watched.json' },
});
const invalid: GraphPayload = {
  status: 'invalid',
  errors: [{ severity: 'error', path: '(file)', message: 'Malformed JSON' }],
  warnings: [],
  source: { name: 'watched.json' },
};

beforeEach(() => {
  useViewer.setState(useViewer.getInitialState(), true);
  vi.mocked(analyze).mockReset().mockResolvedValue(analysis);
});

async function explore() {
  useViewer.getState().showPayload(valid(), 'server');
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  useViewer.getState().pick('b');
  useViewer.getState().select({ kind: 'option', id: 'b' });
  useViewer.getState().openCompare({ choices: { d: 'a' } });
  return useViewer.getState().graphGeneration;
}

it.each(['invalid', 'error'] as const)(
  'preserves exploration after a temporary %s state',
  async (phase) => {
    const generation = await explore();
    if (phase === 'invalid') {
      useViewer.getState().showPayload(invalid, 'server', { live: true });
    } else {
      vi.mocked(analyze).mockRejectedValueOnce(new Error('Analysis failed'));
      useViewer.getState().showPayload(valid(), 'server', { live: true });
    }
    await vi.waitFor(() => expect(useViewer.getState().phase).toBe(phase));
    useViewer.getState().showPayload(valid(), 'server', { live: true });
    await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
    expect(useViewer.getState()).toMatchObject({
      picks: { d: 'b' },
      current: { universe: { choices: { d: 'b' } } },
      compareB: { choices: { d: 'a' } },
      selection: { kind: 'option', id: 'b' },
      panel: 'compare',
      graphGeneration: generation,
      loadError: null,
    });
  },
);

it('opens, switches, and closes evidence without losing the selected option detail', async () => {
  useViewer.getState().showPayload(valid(), 'server');
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  useViewer.getState().select({ kind: 'option', id: 'b' });
  const reasoning: Evidence = {
    kind: 'reasoning',
    ref: 'Ordering argument',
    detail: { summary: 'Ordering is preserved.', steps: ['Writes use one ordered stream.'] },
  };
  const repo: Evidence = { kind: 'repo', ref: 'src/store.ts#L10-L14' };
  useViewer.getState().openEvidence(reasoning);
  expect(useViewer.getState()).toMatchObject({
    selection: { kind: 'option', id: 'b' },
    panel: 'detail',
    evidence: reasoning,
  });
  useViewer.getState().openEvidence(repo);
  expect(useViewer.getState().evidence).toBe(repo);
  expect(useViewer.getState().panel).toBe('detail');
  useViewer.getState().closeEvidence();
  expect(useViewer.getState().evidence).toBeNull();
  expect(useViewer.getState()).toMatchObject({
    selection: { kind: 'option', id: 'b' },
    panel: 'detail',
  });
  useViewer.getState().openEvidence(reasoning);
  useViewer.getState().closePanel();
  expect(useViewer.getState().evidence).toBeNull();
});

it('clears stale evidence when the selection or comparison changes', async () => {
  useViewer.getState().showPayload(valid(), 'server');
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  useViewer.getState().select({ kind: 'option', id: 'b' });
  const reasoning: Evidence = {
    kind: 'reasoning',
    ref: 'Ordering argument',
    detail: { summary: 'Ordering is preserved.', steps: ['Writes use one ordered stream.'] },
  };
  useViewer.getState().openEvidence(reasoning);
  useViewer.getState().select({ kind: 'option', id: 'a' });
  expect(useViewer.getState().evidence).toBeNull();
  useViewer.getState().openEvidence(reasoning);
  useViewer.getState().openCompare();
  expect(useViewer.getState().evidence).toBeNull();
});

it('filters removed options when the same graph recovers', async () => {
  const generation = await explore();
  useViewer.getState().showPayload(invalid, 'server', { live: true });
  useViewer.getState().showPayload(valid('test-graph', ['a', 'c']), 'server', { live: true });
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  expect(useViewer.getState()).toMatchObject({
    picks: {},
    selection: null,
    compareB: { choices: { d: 'a' } },
    graphGeneration: generation,
  });
});

it('keeps the path summary selected and derives fresh content after a live reload', async () => {
  await explore();
  useViewer.getState().select({ kind: 'end', id: END_NODE_ID });
  const generation = useViewer.getState().graphGeneration;
  const revised = valid('test-graph', ['a', 'c']);
  if (revised.status !== 'ok') throw new Error('Expected a valid graph');
  revised.graph.decisions[0]!.options[0]!.summary = 'The revised implementation';
  useViewer.getState().showPayload(revised, 'server', { live: true });
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  const state = useViewer.getState();
  expect(state).toMatchObject({
    selection: { kind: 'end', id: END_NODE_ID },
    panel: 'detail',
    picks: {},
    graphGeneration: generation,
  });
  const summary = summarizePath({
    index: state.index!,
    current: state.current!,
    recommended: state.recommended!,
    ranking: state.ranking,
    picks: state.picks,
  });
  expect(summary.state).toBe('recommended');
  expect(summary.steps[0]?.option?.summary).toBe('The revised implementation');
});

it('resets exploration when a different server graph replaces the invalid graph', async () => {
  const generation = await explore();
  useViewer.getState().showPayload(invalid, 'server', { live: true });
  useViewer.getState().showPayload(valid('different'), 'server', { live: true });
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  expect(useViewer.getState()).toMatchObject({
    picks: {},
    compareB: null,
    selection: null,
    graphGeneration: generation + 1,
  });
});

it('shows derived budget pruning and refuses the same options the solver excludes', async () => {
  const g = graph([decision('d', ['a', 'b'])], {
    budgets: [
      {
        id: 'memory',
        label: 'Memory',
        decision: 'd',
        axis: 'speed',
        metric: 'memory',
        operator: '<=',
        value: 1,
        unit: 'KiB',
        description: 'One option only.',
      },
    ],
  });
  g.decisions[0]!.options[0]!.measurements = [
    {
      metric: 'memory',
      value: 2,
      unit: 'KiB',
      basis: 'documented',
      evidence: [{ kind: 'repo', ref: 'Fixed allocation' }],
    },
  ];
  g.decisions[0]!.options[1]!.measurements = [
    {
      metric: 'memory',
      value: 1,
      unit: 'KiB',
      basis: 'documented',
      evidence: [{ kind: 'repo', ref: 'Fixed allocation' }],
    },
  ];
  const payload: GraphPayload = {
    status: 'ok',
    graph: g,
    warnings: [],
    source: { name: 'budget.json' },
  };
  useViewer.getState().showPayload(payload, 'file');
  await vi.waitFor(() => expect(useViewer.getState().phase).toBe('ready'));
  expect(useViewer.getState().graph?.decisions[0]?.options[0]?.status).toBe('pruned');
  expect(useViewer.getState().current?.universe.choices.d).toBe('b');
  useViewer.getState().pick('a');
  expect(useViewer.getState().notice?.text).toContain('is pruned');
  expect(useViewer.getState().current?.universe.choices.d).toBe('b');
  expect(g.decisions[0]!.options[0]!.status).toBe('candidate');
});
