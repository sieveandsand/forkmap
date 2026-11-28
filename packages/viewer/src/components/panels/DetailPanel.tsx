import {
  axisScore,
  CONCERN_KINDS,
  checkOptionBudgets,
  CORE_CATEGORIES,
  constraintViolations,
  optionScore,
  type Constraint,
  type Decision,
  type Evidence,
  type GraphIndex,
  type Option,
  type Priority,
} from '@forkmap/core';
import {
  ArrowRightLeft,
  Brain,
  Check,
  ChevronRight,
  CornerDownRight,
  ExternalLink,
  FileCode2,
  FileText,
  FlaskConical,
  Gauge,
  ShieldAlert,
  Split,
  Target,
  Wrench,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  CONCERN_LABEL,
  EVIDENCE_LABEL,
  formatCount,
  formatScore,
  formatUniverseCount,
  IMPACT_LABEL,
  plural,
  REVERSIBILITY_LABEL,
  STATUS_LABEL,
} from '../../model/format';
import { categoryTitle, ownLabel, prioritiesByCategory } from '../../model/categories';
import { canOpenEvidence } from '../../model/evidence';
import {
  categoryOutlineReducer,
  initialCategoryOutline,
  tradeoffsByCategory,
  type CategoryTradeoffs,
} from '../../model/tradeoffs';
import { useViewer } from '../../state/store';
import { usePathSummary } from '../../state/use-path-summary';
import { revealNode } from '../Canvas';
import { activateNode } from '../nodes/activate';
import { Fingerprint } from '../nodes/nodes';
import { FidelityMeter, IconButton, ScoreBar, StatusBadge, Tooltip } from '../ui/primitives';

const EVIDENCE_ICON: Record<Evidence['kind'], LucideIcon> = {
  reasoning: Brain,
  repo: FileCode2,
  spike: FlaskConical,
  benchmark: Gauge,
  document: FileText,
};

const CONCERN_ICON: Record<(typeof CONCERN_KINDS)[number], LucideIcon> = {
  failureModes: Zap,
  operations: Wrench,
  security: ShieldAlert,
  migration: ArrowRightLeft,
};

function goTo(id: string) {
  const state = useViewer.getState();
  if (state.index?.decisions.has(id)) state.select({ kind: 'decision', id });
  else state.select({ kind: 'option', id });
  revealNode(id, { center: true });
}

function OptionLink({ id }: { id: string }) {
  const option = useViewer((s) => s.index?.options.get(id));
  return (
    <button type="button" className="inline-link" onClick={() => goTo(id)}>
      {option?.title ?? id}
    </button>
  );
}

function EvidenceChip({
  evidence,
  collapsible = false,
}: {
  evidence: Evidence;
  collapsible?: boolean;
}) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const Icon = EVIDENCE_ICON[evidence.kind];
  const openEvidence = useViewer((s) => s.openEvidence);
  const active = useViewer((s) => s.evidence === evidence);
  const openable = canOpenEvidence(evidence);
  const hasLongRef = evidence.ref.length > 64;
  const showDetails = !collapsible || detailsOpen;
  const content = (
    <>
      <Icon size={12} aria-hidden />
      <span className="evidence-kind">{EVIDENCE_LABEL[evidence.kind]}</span>
      <span
        className={`evidence-ref${collapsible && hasLongRef && !detailsOpen ? ' evidence-ref-clamped' : ''}`}
      >
        {evidence.ref}
      </span>
      {evidence.url ? <ExternalLink size={11} aria-hidden /> : null}
    </>
  );
  return (
    <span className="evidence">
      {openable ? (
        <button
          type="button"
          className={`evidence-chip kind-${evidence.kind}${active ? ' is-active' : ''}`}
          onClick={() => openEvidence(evidence)}
          aria-controls="evidence-pane"
          aria-expanded={active}
          aria-label={`Open ${EVIDENCE_LABEL[evidence.kind].toLowerCase()} evidence: ${evidence.ref}`}
        >
          {content}
        </button>
      ) : evidence.url ? (
        <a
          className={`evidence-chip kind-${evidence.kind}`}
          href={evidence.url}
          target="_blank"
          rel="noreferrer noopener"
        >
          {content}
        </a>
      ) : (
        <span className={`evidence-chip kind-${evidence.kind}`}>{content}</span>
      )}
      {collapsible && (evidence.note || hasLongRef) ? (
        <button
          type="button"
          className="evidence-toggle"
          aria-expanded={detailsOpen}
          onClick={() => setDetailsOpen((open) => !open)}
        >
          {detailsOpen ? 'Hide details' : evidence.note ? 'Full evidence' : 'Full reference'}
        </button>
      ) : null}
      {evidence.note && showDetails ? <span className="evidence-note">{evidence.note}</span> : null}
      {evidence.measurements?.length ? (
        <span className="measurements">
          {evidence.measurements.map((m) => (
            <span key={m.label} className="measurement">
              <span className="measurement-label">{m.label}</span>
              <span className="measurement-value">
                {typeof m.value === 'number' ? formatCount(m.value) : m.value}
                {m.unit ? ` ${m.unit}` : ''}
              </span>
            </span>
          ))}
        </span>
      ) : null}
    </span>
  );
}

function Section({
  title,
  count,
  children,
  action,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section className="panel-section">
      <h3 className={action ? 'has-action' : undefined}>
        {title}
        {count !== undefined ? <span className="count">{count}</span> : null}
        {action ? <span className="panel-section-action">{action}</span> : null}
      </h3>
      {children}
    </section>
  );
}

function TradeoffsSection({
  groups,
  count,
  silentAxes,
}: {
  groups: readonly CategoryTradeoffs[];
  count: number;
  silentAxes: readonly Priority[];
}) {
  const outlineId = useId();
  const categories = groups.map((group) => group.category);
  const [openCategories, dispatch] = useReducer(
    categoryOutlineReducer,
    categories,
    initialCategoryOutline,
  );
  const allOpen =
    categories.length > 0 && categories.every((category) => openCategories.includes(category));

  return (
    <Section
      title="Tradeoffs"
      count={count}
      action={
        categories.length ? (
          <button
            type="button"
            className="panel-section-action-button"
            aria-expanded={allOpen}
            aria-controls={outlineId}
            onClick={() => dispatch({ type: 'set-all', categories, open: !allOpen })}
          >
            {allOpen ? 'Collapse categories' : 'Expand categories'}
          </button>
        ) : undefined
      }
    >
      <div className="tradeoff-category-outline" id={outlineId}>
        {groups.map((group) => (
          <details
            key={group.category}
            className="tradeoff-category"
            open={openCategories.includes(group.category)}
            onToggle={(event) =>
              dispatch({
                type: 'set',
                category: group.category,
                open: event.currentTarget.open,
              })
            }
          >
            <summary className="tradeoff-category-summary">
              <ChevronRight className="tradeoff-category-chevron" size={12} aria-hidden />
              <h4>{group.label}</h4>
              <span className="count">{group.rows.length}</span>
              <span className="tradeoff-score-dots" aria-hidden="true">
                {group.rows.map(({ priority, tradeoff }) => (
                  <span
                    key={priority.axis}
                    className={`tradeoff-score-dot ${tradeoff.score > 0 ? 'is-pos' : tradeoff.score < 0 ? 'is-neg' : 'is-zero'}`}
                    title={`${priority.label} ${formatScore(tradeoff.score)}`}
                  />
                ))}
              </span>
            </summary>
            <ul className="tradeoff-category-rows">
              {group.rows.map(({ priority, tradeoff }) => {
                const label = ownLabel(group, priority);
                return (
                  <li key={priority.axis} className="tradeoff">
                    <div className="tradeoff-head">
                      <span
                        className={`tradeoff-axis${label ? '' : ' is-inherited'}`}
                        title={categoryTitle(priority.category)}
                      >
                        {label ?? priority.label}
                      </span>
                      <span className="tradeoff-weight" title="Priority weight">
                        ×{priority.weight}
                      </span>
                      <ScoreBar
                        value={tradeoff.score}
                        label={`${priority.label} ${tradeoff.score}`}
                      />
                      <span
                        className={`tradeoff-score ${tradeoff.score > 0 ? 'is-pos' : tradeoff.score < 0 ? 'is-neg' : ''}`}
                      >
                        {formatScore(tradeoff.score)}
                      </span>
                    </div>
                    <p className="tradeoff-claim">{tradeoff.claim}</p>
                    <div className="evidence-list">
                      {tradeoff.evidence.map((evidence, i) => (
                        <EvidenceChip
                          key={`${evidence.ref}-${i}`}
                          evidence={evidence}
                          collapsible
                        />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </details>
        ))}
      </div>
      {silentAxes.length ? (
        <p className="muted small">
          No claim on {silentAxes.map((p) => p.label).join(', ')} (scored neutral).
        </p>
      ) : null}
    </Section>
  );
}

interface ConstraintLine {
  constraint: Constraint;
  relation: 'Requires' | 'Excludes' | 'Required by' | 'Alternative required by' | 'Excluded by';
  others: string[];
}

function constraintLines(index: GraphIndex, optionId: string): ConstraintLine[] {
  const lines: ConstraintLine[] = [];
  for (const constraint of index.constraints) {
    if (constraint.from === optionId) {
      lines.push({
        constraint,
        relation: constraint.kind === 'requires' ? 'Requires' : 'Excludes',
        others: constraint.to,
      });
    } else if (constraint.to.includes(optionId)) {
      lines.push({
        constraint,
        relation:
          constraint.kind === 'excludes'
            ? 'Excluded by'
            : constraint.to.length > 1
              ? 'Alternative required by'
              : 'Required by',
        others: [constraint.from],
      });
    }
  }
  return lines;
}

function OptionDetail({ option, decision }: { option: Option; decision: Decision }) {
  const index = useViewer((s) => s.index) as GraphIndex;
  const priorities = useViewer((s) => s.graph?.priorities ?? []);
  const onPath = useViewer((s) => s.path.nodes.has(option.id));
  const current = useViewer((s) => s.current);
  const pick = useViewer((s) => s.pick);
  const lines = constraintLines(index, option.id);
  const unlocks = (index.childrenOf.get(decision.id) ?? [])
    .map((id) => index.decisions.get(id))
    .filter((d): d is Decision => d?.appliesWhen?.includes(option.id) === true);
  const violated = new Set(
    current ? constraintViolations(index, current.universe.choices).map((v) => v.constraint) : [],
  );
  const concerns = CONCERN_KINDS.map((kind) => ({
    kind,
    items: option.concerns?.[kind] ?? [],
  })).filter((group) => group.items.length > 0);
  const tradeoffGroups = tradeoffsByCategory(priorities, option.tradeoffs);
  const tradeoffCount = tradeoffGroups.reduce((total, group) => total + group.rows.length, 0);
  const silentAxes = priorities.filter((p) => !option.tradeoffs.some((t) => t.axis === p.axis));
  const score = optionScore(index, option);

  return (
    <>
      <div className="panel-hero">
        <button type="button" className="breadcrumb" onClick={() => goTo(decision.id)}>
          <Split size={12} aria-hidden />
          {decision.title}
          <ChevronRight size={12} aria-hidden />
        </button>
        <h2 className="panel-title" id="panel-title">
          {option.title}
        </h2>
        <div className="panel-badges">
          <StatusBadge status={option.status} />
          <FidelityMeter level={option.fidelity} />
          <span className="score-pill" title="Weighted score of this option">
            {formatScore(score, 2)}
          </span>
        </div>
      </div>
      {option.statusReason ? (
        <div className={`callout status-${option.status}`}>
          <strong>{STATUS_LABEL[option.status]}</strong>
          <p>{option.statusReason}</p>
          {option.dominatedBy?.length ? (
            <p className="callout-links">
              Beaten by{' '}
              {option.dominatedBy.map((id, i) => (
                <span key={id}>
                  {i > 0 ? ', ' : null}
                  <OptionLink id={id} />
                </span>
              ))}
            </p>
          ) : null}
        </div>
      ) : null}
      <p className="panel-summary">{option.summary}</p>
      <div className="panel-actions">
        {option.status === 'pruned' ? (
          <span className="muted">Pruned options cannot join a universe.</span>
        ) : onPath ? (
          <span className="in-universe">
            <Check size={14} aria-hidden /> In the current universe
          </span>
        ) : (
          <button type="button" className="button is-primary" onClick={() => pick(option.id)}>
            Use in current universe
          </button>
        )}
      </div>

      {index.graph.budgets?.some((b) => b.decision === decision.id) ? (
        <Section title="Hard budgets">
          <ul className="priority-detail">
            {checkOptionBudgets(index.graph, decision.id, option).map((check) => (
              <li key={check.budget.id}>
                <strong>
                  {check.status === 'unknown'
                    ? 'Unverified'
                    : check.status === 'exceeded'
                      ? 'Pruned by budget'
                      : 'Within this limit'}
                </strong>
                <span className="muted">{check.reason}</span>
                <span className="muted small">{check.budget.description}</span>
                {option.measurements
                  ?.find((m) => m.metric === check.budget.metric)
                  ?.evidence.map((e, i) => (
                    <EvidenceChip key={i} evidence={e} />
                  ))}
              </li>
            ))}
          </ul>
          <p className="muted small">
            Checks apply to this decision only. Unknowns remain eligible; a consistent universe is
            not proof of budget compliance.
          </p>
        </Section>
      ) : null}
      <TradeoffsSection
        key={option.id}
        groups={tradeoffGroups}
        count={tradeoffCount}
        silentAxes={silentAxes}
      />

      {concerns.length ? (
        <Section title="Production concerns">
          <div className="concerns">
            {concerns.map(({ kind, items }) => {
              const Icon = CONCERN_ICON[kind];
              return (
                <div key={kind} className={`concern concern-${kind}`}>
                  <h4>
                    <Icon size={13} aria-hidden /> {CONCERN_LABEL[kind]}
                  </h4>
                  <ul>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </Section>
      ) : null}

      {lines.length || unlocks.length ? (
        <Section title="Constraints" count={lines.length + unlocks.length}>
          <ul className="constraint-list">
            {lines.map((line) => (
              <li
                key={`${line.relation}-${line.constraint.id ?? line.constraint.from}-${line.others.join()}`}
                className={`constraint relation-${line.constraint.kind}${violated.has(line.constraint) ? ' is-violated' : ''}`}
              >
                <span className="constraint-relation">{line.relation}</span>
                <span className="constraint-body">
                  {line.others.map((id, i) => (
                    <span key={id}>
                      {i > 0 ? (
                        <span className="muted">
                          {line.constraint.kind === 'requires' ? ' or ' : ' and '}
                        </span>
                      ) : null}
                      <OptionLink id={id} />
                    </span>
                  ))}
                  {line.relation === 'Alternative required by' ? (
                    <span>
                      {' (requires '}
                      {line.constraint.to.map((id, i) => (
                        <span key={id}>
                          {i > 0 ? ' or ' : null}
                          <OptionLink id={id} />
                        </span>
                      ))}
                      {')'}
                    </span>
                  ) : null}
                  <span className="constraint-reason">{line.constraint.reason}</span>
                  {violated.has(line.constraint) ? (
                    <span className="constraint-flag">Violated in the current universe</span>
                  ) : null}
                </span>
              </li>
            ))}
            {unlocks.map((child) => (
              <li key={child.id} className="constraint relation-unlocks">
                <span className="constraint-relation">
                  <CornerDownRight size={12} aria-hidden /> Unlocks
                </span>
                <span className="constraint-body">
                  <button type="button" className="inline-link" onClick={() => goTo(child.id)}>
                    {child.title}
                  </button>
                  <span className="constraint-reason">{child.question}</span>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

let measureContext: CanvasRenderingContext2D | null | undefined;

function textWidth(text: string, font: string): number {
  if (measureContext === undefined) {
    measureContext = document.createElement('canvas').getContext('2d');
  }
  if (!measureContext) return text.length * 6;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

const HEADER_FONT = '560 11px "Inter Variable", Inter, system-ui, sans-serif';

const VOWELS = /[aeiouy]/i;

/**
 * Shorten a word to fit `maxWidth`, cutting where an abbreviation reads naturally: after a
 * consonant that starts a cluster ("correct." from "correctness"), else after any consonant.
 */
function abbreviate(word: string, maxWidth: number): string {
  const fits = (n: number) => textWidth(`${word.slice(0, n)}.`, HEADER_FONT) <= maxWidth;
  const consonantAt = (i: number) => /[a-z]/i.test(word[i] ?? '') && !VOWELS.test(word[i] ?? '');
  for (const natural of [true, false]) {
    for (let n = word.length - 1; n >= 4; n--) {
      if (!fits(n) || !consonantAt(n - 1)) continue;
      if (natural && !consonantAt(n)) continue;
      return `${word.slice(0, n)}.`;
    }
  }
  for (let n = word.length - 1; n >= 3; n--) if (fits(n)) return `${word.slice(0, n)}.`;
  return `${word.slice(0, 3)}.`;
}

/** Shorten words that cannot fit a column on their own; the full label stays on hover. */
export function fitLabel(label: string, maxWidth: number): string {
  if (maxWidth <= 0) return label;
  return label
    .split(' ')
    .map((word) => (textWidth(word, HEADER_FONT) <= maxWidth ? word : abbreviate(word, maxWidth)))
    .join(' ');
}

/** Options by priority: each option's name on its own row, its scores in columns beneath. */
function OptionMatrix({ decision, chosen }: { decision: Decision; chosen: string | undefined }) {
  const priorities = useViewer((s) => s.graph?.priorities ?? []);
  const grid = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const update = () => setWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // Columns share the row after its padding (16) and gaps (4 each); cells pad 4px a side.
  const column = width > 0 ? (width - 16 - 4 * (priorities.length - 1)) / priorities.length - 8 : 0;
  const labels = useMemo(
    () => priorities.map((p) => fitLabel(p.label, column)),
    [priorities, column],
  );
  return (
    <div
      className="matrix"
      role="table"
      aria-label={`Options for ${decision.title} by priority`}
      style={{ '--axes': priorities.length } as CSSProperties}
    >
      <div className="matrix-head" role="row" ref={grid}>
        {priorities.map((p, i) => (
          <Tooltip
            key={p.axis}
            side="top"
            content={
              <span className="tooltip-reason">
                <strong>Priority · weight {p.weight}</strong>
                {p.label}
                <span className="muted small">{CORE_CATEGORIES[p.category]}</span>
                {p.description ? <span className="muted">{p.description}</span> : null}
              </span>
            }
          >
            <span role="columnheader" className="matrix-axis" tabIndex={0} aria-label={p.label}>
              {labels[i]}
            </span>
          </Tooltip>
        ))}
      </div>
      {decision.options.map((option) => (
        <div
          role="rowgroup"
          key={option.id}
          className={`matrix-group status-${option.status}${chosen === option.id ? ' is-current' : ''}`}
        >
          <div role="row" className="matrix-title-row">
            <span role="rowheader" aria-colspan={priorities.length} className="matrix-option">
              <button
                type="button"
                className="matrix-option-button"
                onClick={() => activateNode(option.id)}
              >
                <span className="matrix-option-title">{option.title}</span>
                <StatusBadge status={option.status} compact />
              </button>
            </span>
          </div>
          <div role="row" className="matrix-scores">
            {priorities.map((p) => {
              const score = axisScore(option, p.axis);
              return (
                <span
                  role="cell"
                  key={p.axis}
                  className={`matrix-cell score-${score}`}
                  aria-label={`${option.title}: ${p.label} ${formatScore(score)}`}
                >
                  {formatScore(score)}
                </span>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function DecisionDetail({ decision }: { decision: Decision }) {
  const index = useViewer((s) => s.index) as GraphIndex;
  const chosen = useViewer((s) => s.current?.universe.choices[decision.id]);
  const parentId = index.parentOf.get(decision.id);
  const parent = parentId ? index.decisions.get(parentId) : undefined;
  return (
    <>
      <div className="panel-hero">
        <span className="eyebrow">
          {parent ? (
            <>
              <CornerDownRight size={12} aria-hidden /> Conditional decision
            </>
          ) : (
            <>
              <Split size={12} aria-hidden /> Decision
            </>
          )}
        </span>
        <h2 className="panel-title" id="panel-title">
          {decision.title}
        </h2>
        <p className="panel-question">{decision.question}</p>
        <div className="panel-badges">
          <span className={`chip impact-${decision.impact}`}>
            <span className={`impact-dot impact-${decision.impact}`} aria-hidden />{' '}
            {IMPACT_LABEL[decision.impact]}
          </span>
          <span className={`chip reversibility-${decision.reversibility}`}>
            {REVERSIBILITY_LABEL[decision.reversibility]}
          </span>
        </div>
      </div>
      {parent && decision.appliesWhen ? (
        <div className="callout">
          <strong>Only applies when</strong>
          <p>
            {decision.appliesWhen.map((id, i) => (
              <span key={id}>
                {i > 0 ? <span className="muted"> or </span> : null}
                <OptionLink id={id} />
              </span>
            ))}{' '}
            is chosen for {parent.title}.
          </p>
        </div>
      ) : null}
      <Section title="Why it matters">
        <p className="panel-text">{decision.whyItMatters}</p>
      </Section>
      <Section title="Options" count={decision.options.length}>
        <OptionMatrix decision={decision} chosen={chosen} />
        <p className="muted small">Click an option to put it in the current universe.</p>
      </Section>
    </>
  );
}

function OverviewDetail() {
  const graph = useViewer((s) => s.graph);
  const ranking = useViewer((s) => s.ranking);
  const payload = useViewer((s) => s.payload);
  if (!graph || !ranking) return null;
  const options = graph.decisions.reduce((n, d) => n + d.options.length, 0);
  const conditional = graph.decisions.filter((d) => d.appliesWhen).length;
  return (
    <>
      <div className="panel-hero">
        <span className="eyebrow">
          <Target size={12} aria-hidden /> Feature
        </span>
        <h2 className="panel-title" id="panel-title">
          {graph.title}
        </h2>
        <p className="panel-question">{graph.feature.request}</p>
      </div>
      {graph.feature.context ? (
        <Section title="Context">
          <p className="panel-text">{graph.feature.context}</p>
        </Section>
      ) : null}
      <Section title="Shape">
        <dl className="stat-grid">
          <div>
            <dt>Decisions</dt>
            <dd>{graph.decisions.length}</dd>
          </div>
          <div>
            <dt>Options</dt>
            <dd>{options}</dd>
          </div>
          <div>
            <dt>Universes</dt>
            <dd>{formatUniverseCount(ranking)}</dd>
          </div>
          <div>
            <dt>
              {ranking.truncated
                ? `Contenders in ${ranking.approximate ? 'approximate ' : ''}top ${formatCount(ranking.ranked)}`
                : 'Contenders'}
            </dt>
            <dd>{formatCount(ranking.contenders)}</dd>
          </div>
        </dl>
        <p className="muted small">
          {plural(conditional, 'conditional decision')} ·{' '}
          {plural(graph.constraints?.length ?? 0, 'constraint')}
          {graph.repo ? ` · repo ${graph.repo.name}` : ''}
        </p>
      </Section>
      <Section title="Project priorities" count={graph.priorities.length}>
        <ul className="category-detail">
          {prioritiesByCategory(graph.priorities).map((group) => (
            <li key={group.category}>
              <span className="category-detail-head">{group.label}</span>
              <ul className="priority-detail">
                {group.priorities.map((p) => (
                  <li key={p.axis}>
                    <span className="priority-detail-head">
                      {ownLabel(group, p) ? <strong>{p.label}</strong> : null}
                      <span className="priority-detail-weight muted">weight {p.weight}</span>
                    </span>
                    {p.description ? <span className="muted">{p.description}</span> : null}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Section>
      {graph.budgets?.length ? (
        <Section title="Hard budgets" count={graph.budgets.length}>
          <ul className="priority-detail">
            {graph.budgets.map((b) => (
              <li key={b.id}>
                <strong>
                  {b.label} {b.operator} {b.value} {b.unit}
                </strong>
                <span className="muted">
                  {graph.decisions.find((d) => d.id === b.decision)?.title} · {b.description}
                </span>
              </li>
            ))}
          </ul>
          <p className="muted small">
            Known violations are pruned before ranking. Estimates and missing measurements remain
            unverified. Limits apply separately to each named decision, without summing across
            decisions.
          </p>
        </Section>
      ) : null}
      {graph.defaults?.length ? (
        <Section title="Sensible defaults" count={graph.defaults.length}>
          <p className="muted small">Low-impact or easily reversed choices that do not branch.</p>
          <ul className="defaults">
            {graph.defaults.map((d) => (
              <li key={d.topic}>
                <span className="defaults-topic">{d.topic}</span>
                <span className="defaults-choice">{d.choice}</span>
                {d.rationale ? <span className="muted small">{d.rationale}</span> : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {payload?.source ? (
        <p className="panel-source mono">{payload.source.path ?? payload.source.name}</p>
      ) : null}
    </>
  );
}

function PathSummaryDetail() {
  const summary = usePathSummary();
  const index = useViewer((s) => s.index);
  const recommended = useViewer((s) => s.recommended);
  const openCompare = useViewer((s) => s.openCompare);
  if (!summary || !index || !recommended) return null;
  const maxAbs = Math.max(2, ...(summary.score?.axes ?? []).map((a) => Math.abs(a.score)));
  return (
    <div className="path-summary-detail">
      <div className="panel-hero">
        <span className="eyebrow">Path summary</span>
        <h2 className="panel-title" id="panel-title">
          {summary.headline}
        </h2>
        <p className="muted">{index.graph.feature.request}</p>
        <div className="panel-badges">
          {summary.score ? (
            <span className="score-pill">
              {formatScore(summary.score.weighted, 2)} weighted score
            </span>
          ) : null}
          {summary.standing ? <span className="muted small">{summary.standing}</span> : null}
          <span className="muted small">
            {summary.steps.length} of {index.sequence.length} decisions apply
          </span>
        </div>
        {summary.state === 'recommended' ? (
          <p className="muted small">Click options to explore another path.</p>
        ) : null}
      </div>
      {summary.missing.map(({ decision }) => (
        <div className="callout is-bad" key={decision.id}>
          <strong>No choice for {decision.title}</strong>
          <p>
            {decision.options.every((option) => option.status === 'pruned')
              ? 'Every option is pruned, so no complete path can pass through this decision.'
              : 'No option is selected for this applicable decision.'}
          </p>
        </div>
      ))}
      {summary.violations.length ? (
        <div className="callout is-bad">
          <strong>Inconsistent picks</strong>
          {summary.violations.map((violation, i) => (
            <p key={i}>{violation.message}</p>
          ))}
        </div>
      ) : null}
      {summary.state === 'inconsistent' && !summary.violations.length ? (
        <div className="callout is-bad">
          <strong>No consistent path found</strong>
          <p>
            The solver could not complete a consistent path for these picks within its search
            budget.
          </p>
        </div>
      ) : null}
      {summary.dominated.map((option) => (
        <div className="callout status-dominated" key={option.id}>
          <strong>
            Dominated pick: <OptionLink id={option.id} />
          </strong>
          <p>{option.statusReason}</p>
          {option.dominatedBy?.length ? (
            <p>
              Beaten by{' '}
              {option.dominatedBy.map((id, i) => (
                <span key={id}>
                  {i ? ', ' : ''}
                  <OptionLink id={id} />
                </span>
              ))}
            </p>
          ) : null}
        </div>
      ))}
      {summary.budgets
        .filter((budget) => budget.status === 'unknown')
        .map((budget) => (
          <div className="callout" key={budget.budget.id}>
            <strong>Budget check unverified</strong>
            <p>{budget.reason}</p>
          </div>
        ))}
      {summary.changeCount || summary.dropped.length ? (
        <Section title="Changes from recommended" count={summary.changeCount}>
          <ul className="path-summary-changes">
            {summary.steps
              .filter((step) => step.change)
              .map(({ decision, option, was, change }) => (
                <li key={decision.id}>
                  <strong>{decision.title}</strong>:{' '}
                  {change === 'only-b' ? (
                    'Now applies → '
                  ) : (
                    <>{was ? <OptionLink id={was.id} /> : 'No choice'} → </>
                  )}
                  {option ? <OptionLink id={option.id} /> : 'No choice'}
                </li>
              ))}
            {summary.dropped.map((id) => (
              <li key={id}>No longer applies: {index.decisions.get(id)?.title}</li>
            ))}
          </ul>
          {summary.changeCount ? (
            <p className="muted small">
              {plural(summary.pickedChanges, 'change')} fixed by current picks;{' '}
              {plural(summary.followOnChanges, 'follow-on change')} from constraints and
              preferences. Picks include parents selected to enable conditional decisions. Decisions
              that no longer apply are listed separately from the change count.
            </p>
          ) : null}
          {summary.state !== 'only' ? (
            <button type="button" className="inline-link" onClick={() => openCompare(recommended)}>
              Compare with recommended
            </button>
          ) : null}
        </Section>
      ) : null}
      <Section title="The path, decision by decision" count={summary.steps.length}>
        <ol className="path-summary-steps">
          {summary.steps.map(({ decision, option, change }) => (
            <li key={decision.id} className={decision.appliesWhen ? 'is-conditional' : undefined}>
              <button
                type="button"
                className="inline-link path-summary-decision"
                onClick={() => goTo(decision.id)}
              >
                {decision.title}
              </button>
              {decision.appliesWhen ? (
                <p className="muted small">
                  Only if{' '}
                  {decision.appliesWhen
                    .map((id) => index.options.get(id)?.title ?? id)
                    .join(' or ')}
                </p>
              ) : null}
              {option ? (
                <>
                  <div>
                    <OptionLink id={option.id} />
                  </div>
                  <p>{option.summary}</p>
                  <div className="panel-badges">
                    {option.status !== 'recommended' && option.status !== 'chosen' ? (
                      <StatusBadge status={option.status} />
                    ) : null}
                    <FidelityMeter level={option.fidelity} />
                    {decision.reversibility === 'hard' ||
                    decision.reversibility === 'irreversible' ? (
                      <span className="muted small">
                        {REVERSIBILITY_LABEL[decision.reversibility]}
                      </span>
                    ) : null}
                    {change ? (
                      <span className="small accent-icon">
                        {change === 'only-b' ? 'Now applies' : 'Changed'}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <p className="muted">No available choice</p>
              )}
            </li>
          ))}
        </ol>
        {summary.inactive.length ? (
          <p className="muted small">
            Not on this path:{' '}
            {summary.inactive.map((id) => index.decisions.get(id)?.title).join(', ')}.
          </p>
        ) : null}
      </Section>
      {summary.score ? (
        <Section title="Net effect on priorities">
          <dl className="axis-list">
            {summary.score.axes.map((axis) => (
              <div className="axis-row" key={axis.axis}>
                <dt>{axis.label}</dt>
                <dd>
                  <ScoreBar
                    value={axis.score}
                    max={maxAbs}
                    label={`${axis.label} ${formatScore(axis.score)}`}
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
          <p className="muted small">
            Sums of authored −2…+2 judgments across the path; not measured quantities or changes
            from recommended.
          </p>
        </Section>
      ) : null}
      {summary.concerns.length ? (
        <Section title="Production concerns on this path" count={summary.concerns.length}>
          <div className="concerns">
            {CONCERN_KINDS.map((kind) => {
              const items = summary.concerns.filter((concern) => concern.kind === kind);
              const Icon = CONCERN_ICON[kind];
              return items.length ? (
                <div key={kind} className={`concern concern-${kind}`}>
                  <h4>
                    <Icon size={13} aria-hidden /> {CONCERN_LABEL[kind]}
                  </h4>
                  <ul>
                    {items.map(({ option, text }, i) => (
                      <li key={`${option.id}-${i}`}>
                        <OptionLink id={option.id} />: {text}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null;
            })}
          </div>
        </Section>
      ) : null}
    </div>
  );
}

export function DetailPanel() {
  const selection = useViewer((s) => s.selection);
  const index = useViewer((s) => s.index);
  const closePanel = useViewer((s) => s.closePanel);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [selection?.id]);
  if (!selection || !index) return null;
  let content: ReactNode = null;
  if (selection.kind === 'option') {
    const option = index.options.get(selection.id);
    const decisionId = index.decisionOf.get(selection.id);
    const decision = decisionId ? index.decisions.get(decisionId) : undefined;
    if (option && decision) content = <OptionDetail option={option} decision={decision} />;
  } else if (selection.kind === 'decision') {
    const decision = index.decisions.get(selection.id);
    if (decision) content = <DecisionDetail decision={decision} />;
  } else if (selection.kind === 'end') {
    content = <PathSummaryDetail />;
  } else {
    content = <OverviewDetail />;
  }
  const option = selection.kind === 'option' ? index.options.get(selection.id) : undefined;
  return (
    <aside className="panel" aria-labelledby="panel-title">
      <div className="panel-bar">
        <span className="panel-kind">
          {selection.kind === 'option'
            ? 'Option'
            : selection.kind === 'decision'
              ? 'Decision'
              : selection.kind === 'end'
                ? 'Path summary'
                : 'Overview'}
        </span>
        {option ? <Fingerprint option={option} /> : null}
        <IconButton label="Close panel" onClick={closePanel} className="panel-close">
          <X size={15} />
        </IconButton>
      </div>
      <div className="panel-body" ref={body}>
        {content}
      </div>
    </aside>
  );
}
