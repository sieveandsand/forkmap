import { compareUniverses, universeKey, type RankedUniverse } from '@forkmap/core';
import { ArrowLeftRight, ChevronDown, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { rankOf } from '../../model/analysis';
import { categoryTitle } from '../../model/categories';
import { formatRank, formatScore, plural } from '../../model/format';
import { useViewer } from '../../state/store';
import { revealNode } from '../Canvas';
import { IconButton, Tooltip } from '../ui/primitives';

function OptionName({ id }: { id: string | undefined }) {
  const option = useViewer((s) => (id ? s.index?.options.get(id) : undefined));
  if (!id) return <span className="muted">Does not apply</span>;
  return (
    <button
      type="button"
      className="inline-link compare-option"
      onClick={() => {
        useViewer.getState().select({ kind: 'option', id });
        revealNode(id, { center: true });
      }}
    >
      {option?.title ?? id}
    </button>
  );
}

function universeLabel(
  ranked: RankedUniverse,
  recommendedKey: string | null,
  approximate: boolean,
): string {
  return `${formatRank(ranked.rank, approximate)}${ranked.key === recommendedKey ? ' · Recommended' : ''} · ${formatScore(ranked.score.weighted, 2)}`;
}

export function ComparePanel() {
  const index = useViewer((s) => s.index);
  const current = useViewer((s) => s.current);
  const compareB = useViewer((s) => s.compareB);
  const ranking = useViewer((s) => s.ranking);
  const recommendedKey = useViewer((s) => s.recommendedKey);
  const setCompareB = useViewer((s) => s.setCompareB);
  const swapCompare = useViewer((s) => s.swapCompare);
  const closePanel = useViewer((s) => s.closePanel);
  const [showSame, setShowSame] = useState(false);

  const comparison = useMemo(
    () =>
      index && current && compareB ? compareUniverses(index, current.universe, compareB) : null,
    [index, current, compareB],
  );
  const choices = useMemo(() => {
    const seen = new Set<string>();
    return [...(ranking?.topContenders ?? []), ...(ranking?.top ?? [])]
      .filter((u) => (seen.has(u.key) ? false : (seen.add(u.key), true)))
      .sort((a, b) => a.rank - b.rank)
      .slice(0, 40);
  }, [ranking]);

  if (!index || !current || !compareB || !comparison) return null;
  const aKey = universeKey(index, current.universe);
  const bKey = universeKey(index, compareB);
  const aRank = ranking ? rankOf(ranking, aKey) : undefined;
  const bRank = ranking ? rankOf(ranking, bKey) : undefined;
  const approximate = ranking?.approximate ?? false;
  const changed = comparison.decisions.filter((d) => d.kind !== 'same');
  const same = comparison.decisions.filter((d) => d.kind === 'same');
  const maxAbs = Math.max(1, ...comparison.axes.flatMap((a) => [Math.abs(a.a), Math.abs(a.b)]));
  const priorities = new Map((index.priorities ?? []).map((p) => [p.axis, p.label]));
  const delta = comparison.weighted.delta;

  return (
    <aside className="panel is-compare" aria-labelledby="compare-title">
      <div className="panel-bar">
        <span className="panel-kind" id="compare-title">
          Compare universes
        </span>
        <IconButton label="Close comparison" onClick={closePanel} className="panel-close">
          <X size={15} />
        </IconButton>
      </div>
      <div className="panel-body">
        <div className="compare-pair">
          <div className="compare-side side-a">
            <span className="side-label">
              <span className="side-swatch" aria-hidden /> A · current
            </span>
            <strong>
              {aKey === recommendedKey
                ? 'Recommended'
                : aRank
                  ? `Universe ${formatRank(aRank, approximate)}`
                  : 'Custom universe'}
            </strong>
            <span className="side-score">{formatScore(comparison.weighted.a, 2)}</span>
          </div>
          <Tooltip content="Swap A and B">
            <IconButton label="Swap A and B" onClick={swapCompare} className="compare-swap">
              <ArrowLeftRight size={14} />
            </IconButton>
          </Tooltip>
          <div className="compare-side side-b">
            <span className="side-label">
              <span className="side-swatch" aria-hidden /> B
            </span>
            <label className="select">
              <span className="visually-hidden">Universe B</span>
              <select
                value={bKey}
                onChange={(event) => {
                  const next = choices.find((u) => u.key === event.target.value);
                  if (next) setCompareB(next.universe);
                }}
              >
                {choices.some((u) => u.key === bKey) ? null : (
                  <option value={bKey}>Custom universe</option>
                )}
                {choices.map((u) => (
                  <option key={u.key} value={u.key}>
                    {universeLabel(u, recommendedKey, approximate)}
                    {u.contender ? '' : ' · beaten'}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} aria-hidden />
            </label>
            <span className="side-score">
              {formatScore(comparison.weighted.b, 2)}
              {bRank ? <span className="muted"> · {formatRank(bRank, approximate)}</span> : null}
            </span>
          </div>
        </div>

        <p className={`compare-verdict ${delta > 0.001 ? 'is-b' : delta < -0.001 ? 'is-a' : ''}`}>
          {comparison.counts.different + comparison.counts.onlyA + comparison.counts.onlyB === 0
            ? 'A and B are the same universe.'
            : `${plural(changed.length, 'decision')} differ. ${
                Math.abs(delta) < 0.001
                  ? 'They score the same.'
                  : `${delta > 0 ? 'B' : 'A'} scores ${formatScore(Math.abs(delta), 2).replace('+', '')} higher on weighted priorities.`
              }`}
        </p>

        <section className="panel-section">
          <h3>Tradeoff summary</h3>
          <div className="axis-compare" role="table" aria-label="Score per priority">
            {comparison.axes.map((axis) => (
              <div className="axis-compare-row" role="row" key={axis.axis}>
                <span
                  className="axis-compare-label"
                  role="rowheader"
                  title={categoryTitle(
                    index.priorities.find((p) => p.axis === axis.axis)!.category,
                  )}
                >
                  {axis.label}
                  <span className="muted"> ×{axis.weight}</span>
                </span>
                <span className="axis-compare-bars" role="cell">
                  <span
                    className="hbar side-a"
                    style={{ width: `${(Math.max(0, axis.a) / maxAbs) * 100}%` }}
                  />
                  <span
                    className="hbar side-b"
                    style={{ width: `${(Math.max(0, axis.b) / maxAbs) * 100}%` }}
                  />
                </span>
                <span className="axis-compare-values" role="cell">
                  <span className="value-a">{formatScore(axis.a)}</span>
                  <span className="value-b">{formatScore(axis.b)}</span>
                  <span
                    className={`delta ${axis.delta > 0 ? 'is-pos' : axis.delta < 0 ? 'is-neg' : ''}`}
                  >
                    {axis.delta === 0 ? '=' : formatScore(axis.delta)}
                  </span>
                </span>
              </div>
            ))}
          </div>
          <p className="muted small">
            Delta is B minus A. Bars show positive tradeoff scores, not measured quantities.
          </p>
        </section>

        <section className="panel-section">
          <h3>
            Decisions that differ <span className="count">{changed.length}</span>
          </h3>
          <ul className="diff-list">
            {changed.map((diff) => (
              <li key={diff.decision} className={`diff kind-${diff.kind}`}>
                <span className="diff-decision">
                  {index.decisions.get(diff.decision)?.title ?? diff.decision}
                </span>
                <span className="diff-options">
                  <span className="diff-a">
                    <OptionName id={diff.a} />
                  </span>
                  <span className="diff-arrow" aria-hidden>
                    →
                  </span>
                  <span className="diff-b">
                    <OptionName id={diff.b} />
                  </span>
                </span>
                {diff.axisDeltas.length ? (
                  <span className="diff-deltas">
                    {diff.axisDeltas.map((d) => (
                      <span
                        key={d.axis}
                        className={`delta-chip ${d.delta > 0 ? 'is-pos' : 'is-neg'}`}
                      >
                        {formatScore(d.delta)} {priorities.get(d.axis) ?? d.axis}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="muted small">No difference on any priority.</span>
                )}
              </li>
            ))}
          </ul>
          {same.length ? (
            <>
              <button
                type="button"
                className="disclosure"
                aria-expanded={showSame}
                onClick={() => setShowSame(!showSame)}
              >
                <ChevronDown size={13} aria-hidden className={showSame ? 'is-open' : undefined} />
                {plural(same.length, 'shared decision')}
              </button>
              {showSame ? (
                <ul className="diff-list is-same">
                  {same.map((diff) => (
                    <li key={diff.decision} className="diff kind-same">
                      <span className="diff-decision">
                        {index.decisions.get(diff.decision)?.title ?? diff.decision}
                      </span>
                      <span className="diff-options">
                        <OptionName id={diff.a} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          ) : null}
        </section>
        <p className="muted small compare-legend">
          <span className="legend-swatch side-a" aria-hidden /> A is drawn in the accent colour,{' '}
          <span className="legend-swatch side-b" aria-hidden /> B in amber where it diverges. Click
          options on the canvas to change A.
        </p>
      </div>
    </aside>
  );
}
