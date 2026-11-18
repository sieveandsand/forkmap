import {
  compareUniverses,
  universeBudgetChecks,
  scoreUniverse,
  universeKey,
  type RankedUniverse,
  type Universe,
} from '@forkmap/core';
import { Columns2, RotateCcw, Sparkles, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { rankOf } from '../../model/analysis';
import { groupByCategory } from '../../model/categories';
import {
  formatCount,
  formatRank,
  formatScore,
  formatUniverseCount,
  plural,
} from '../../model/format';
import { useViewer } from '../../state/store';
import { IconButton, ScoreBar, Tooltip } from '../ui/primitives';

function useDiffTitles(universe: Universe | null): string[] {
  const index = useViewer((s) => s.index);
  const recommended = useViewer((s) => s.recommended);
  return useMemo(() => {
    if (!index || !recommended || !universe) return [];
    return compareUniverses(index, recommended, universe)
      .decisions.filter((d) => d.kind === 'different' || d.kind === 'only-b')
      .map((d) => (d.b ? (index.options.get(d.b)?.title ?? d.b) : ''))
      .filter(Boolean);
  }, [index, recommended, universe]);
}

function CurrentUniverse() {
  const index = useViewer((s) => s.index);
  const current = useViewer((s) => s.current);
  const currentKey = useViewer((s) => s.currentKey);
  const recommendedKey = useViewer((s) => s.recommendedKey);
  const ranking = useViewer((s) => s.ranking);
  const picks = useViewer((s) => s.picks);
  const resetUniverse = useViewer((s) => s.resetUniverse);
  const openCompare = useViewer((s) => s.openCompare);
  const diffs = useDiffTitles(current?.universe ?? null);
  const score = useMemo(
    () => (index && current ? scoreUniverse(index, current.universe) : null),
    [index, current],
  );
  if (!index || !current || !score || !ranking) return null;
  const budgetChecks = universeBudgetChecks(index, current.universe);
  const unknownBudgets = budgetChecks.filter((b) => b.status === 'unknown').length;
  const isRecommended = currentKey === recommendedKey;
  const rank = rankOf(ranking, currentKey);
  const standing = !current.consistent
    ? ''
    : rank !== undefined
      ? ` · ${formatRank(rank, ranking.approximate)} of ${formatUniverseCount(ranking)}`
      : ` · outside the ${ranking.approximate ? 'approximate ' : ''}top ${formatCount(ranking.top.length)}`;
  const custom = Object.keys(picks).length > 0 && !isRecommended;
  const maxAbs = Math.max(2, ...score.axes.map((a) => Math.abs(a.score)));
  const categoryOf = new Map(index.priorities.map((p) => [p.axis, p.category]));
  const axisGroups = groupByCategory(score.axes, (axis) => categoryOf.get(axis.axis)!);

  return (
    <section className="current-universe" aria-label="Current universe">
      <div className="current-universe-head">
        <span className="eyebrow">Current universe</span>
        <span className="current-universe-actions">
          {custom ? (
            <Tooltip content="Back to the recommended universe  R">
              <IconButton label="Reset to recommended" onClick={resetUniverse}>
                <RotateCcw size={14} />
              </IconButton>
            </Tooltip>
          ) : null}
          <Tooltip content="Compare with another universe  C">
            <IconButton label="Compare universes" onClick={() => openCompare()}>
              <Columns2 size={14} />
            </IconButton>
          </Tooltip>
        </span>
      </div>
      <div className="current-universe-title">
        {isRecommended ? (
          <>
            <Sparkles size={14} className="accent-icon" aria-hidden /> Recommended
          </>
        ) : (
          <>Custom · {plural(diffs.length, 'change')}</>
        )}
      </div>
      <div className="current-universe-score">
        <span className="big-score">{formatScore(score.weighted, 2)}</span>
        <span className="muted">weighted score{standing}</span>
      </div>
      {!current.consistent ? (
        <div className="callout is-bad" role="status">
          <TriangleAlert size={14} aria-hidden />
          <div>
            <strong>Inconsistent picks</strong>
            {current.violations.map((v) => (
              <p key={v.message}>{v.message}</p>
            ))}
          </div>
        </div>
      ) : null}
      {budgetChecks.length ? (
        <p className="muted small" role="status">
          {unknownBudgets
            ? `${plural(unknownBudgets, 'budget check')} unverified`
            : 'Selected measurements meet their scoped budgets'}
          . Consistency does not certify system compliance.
        </p>
      ) : null}
      <div className="axis-list">
        {axisGroups.map((group) => (
          <section className="category-group" key={group.category} aria-label={group.label}>
            <h3 className="category-head">{group.label}</h3>
            <dl>
              {group.items.map((axis) => (
                <div className="axis-row" key={axis.axis}>
                  <dt title={axis.label}>{axis.label}</dt>
                  <dd>
                    <ScoreBar
                      value={axis.score}
                      max={maxAbs}
                      label={`${axis.label} ${axis.score}`}
                    />
                    <span
                      className={`axis-value ${axis.score > 0 ? 'is-pos' : axis.score < 0 ? 'is-neg' : ''}`}
                    >
                      {formatScore(axis.score)}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="axis-note muted small">
        Scores are tradeoff judgments, not measured quantities.
      </p>
    </section>
  );
}

function UniverseRow({ ranked }: { ranked: RankedUniverse }) {
  const currentKey = useViewer((s) => s.currentKey);
  const recommendedKey = useViewer((s) => s.recommendedKey);
  const bKey = useViewer((s) => (s.compareB && s.index ? universeKey(s.index, s.compareB) : null));
  const setUniverse = useViewer((s) => s.setUniverse);
  const openCompare = useViewer((s) => s.openCompare);
  const diffs = useDiffTitles(ranked.universe);
  const active = ranked.key === currentKey;
  const isB = ranked.key === bKey;
  const isRecommended = ranked.key === recommendedKey;
  return (
    <li className={`universe-item${active ? ' is-active' : ''}${isB ? ' is-b' : ''}`}>
      <button
        type="button"
        className="universe-row"
        onClick={() => setUniverse(ranked.universe)}
        aria-current={active}
      >
        <span className="universe-rank">{ranked.rank}</span>
        <span className="universe-body">
          <span className="universe-title">
            {isRecommended ? (
              <>
                <Sparkles size={12} className="accent-icon" aria-hidden /> Recommended
              </>
            ) : (
              plural(diffs.length, 'change')
            )}
            {ranked.contender ? null : <span className="universe-tag">beaten</span>}
          </span>
          <span className="universe-diffs">
            {isRecommended ? 'Chosen and recommended options' : diffs.join(' · ')}
          </span>
        </span>
        <span className="universe-score">{formatScore(ranked.score.weighted, 2)}</span>
      </button>
      <Tooltip content="Compare with current" side="right">
        <IconButton
          label={`Compare universe ${ranked.rank} with the current universe`}
          className="universe-compare"
          onClick={() => openCompare(ranked.universe)}
        >
          <Columns2 size={13} />
        </IconButton>
      </Tooltip>
    </li>
  );
}

export function UniverseRail() {
  const ranking = useViewer((s) => s.ranking);
  const graph = useViewer((s) => s.graph);
  const [filter, setFilter] = useState<'contenders' | 'all'>('contenders');
  if (!ranking || !graph) return null;
  const list = (filter === 'contenders' ? ranking.topContenders : ranking.top).slice(0, 30);
  const maxWeight = Math.max(...graph.priorities.map((p) => p.weight));
  const top = `${ranking.approximate ? 'approximate ' : ''}top ${formatCount(ranking.ranked)} of ${formatUniverseCount(ranking)}`;

  return (
    <aside className="rail" aria-label="Universes">
      <div className="rail-scroll">
        <CurrentUniverse />
        <section className="rail-section" aria-labelledby="ranked-heading">
          <div className="rail-section-head">
            <h2 id="ranked-heading">Ranked universes</h2>
            <span className="muted">
              {ranking.truncated ? top : `${formatUniverseCount(ranking)} total`}
            </span>
          </div>
          <div className="segmented" role="radiogroup" aria-label="Which universes to list">
            <button
              type="button"
              role="radio"
              aria-checked={filter === 'contenders'}
              className={filter === 'contenders' ? 'is-on' : undefined}
              onClick={() => setFilter('contenders')}
            >
              Contenders <span className="count">{formatCount(ranking.contenders)}</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={filter === 'all'}
              className={filter === 'all' ? 'is-on' : undefined}
              onClick={() => setFilter('all')}
            >
              All by score
            </button>
          </div>
          <p className="rail-hint">
            {filter === 'contenders'
              ? `Universes no other universe beats on every priority${ranking.truncated ? `, among the ${top}` : ''}.`
              : ranking.truncated
                ? `The ${top} consistent universes, ranked by weighted priorities.`
                : 'Every consistent universe, ranked by weighted priorities.'}
            {ranking.approximate ? ' The search stopped early, so better universes may exist.' : ''}
          </p>
          <ol className="universe-list">
            {list.map((ranked) => (
              <UniverseRow key={ranked.key} ranked={ranked} />
            ))}
          </ol>
        </section>
        <section className="rail-section" aria-labelledby="priorities-heading">
          <div className="rail-section-head">
            <h2 id="priorities-heading">Priorities</h2>
            <span className="muted">weights</span>
          </div>
          {groupByCategory(graph.priorities, (p) => p.category).map((group) => (
            <section className="category-group" key={group.category} aria-label={group.label}>
              <h3 className="category-head">{group.label}</h3>
              <ul className="priority-list">
                {group.items.map((priority) => (
                  <li key={priority.axis} title={priority.description}>
                    <span className="priority-label">{priority.label}</span>
                    <span className="priority-bar" aria-hidden>
                      <span style={{ width: `${(priority.weight / maxWeight) * 100}%` }} />
                    </span>
                    <span className="priority-weight">{priority.weight}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      </div>
    </aside>
  );
}
