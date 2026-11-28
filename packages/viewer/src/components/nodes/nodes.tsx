import { axisScore, optionScore, type Decision, type Option } from '@forkmap/core';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Ban, CornerDownRight, Flag, Link2, Split, Target } from 'lucide-react';
import { memo, type CSSProperties, type KeyboardEvent } from 'react';
import {
  formatScore,
  plural,
  IMPACT_LABEL,
  REVERSIBILITY_LABEL,
  STATUS_LABEL,
} from '../../model/format';
import {
  GROUP,
  GROUP_WIDTH,
  groupHeaderHeight,
  groupHeight,
  OPTION_SIZE,
  optionOffset,
} from '../../model/layout';
import { constraintMark, useViewer } from '../../state/store';
import { usePathSummary } from '../../state/use-path-summary';
import { FidelityMeter, STATUS_ICON, Tooltip } from '../ui/primitives';
import { activateNode } from './activate';

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} className="fm-handle" />
      <Handle type="source" position={Position.Right} isConnectable={false} className="fm-handle" />
    </>
  );
}

function onActivateKey(event: KeyboardEvent<HTMLDivElement>, id: string) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    activateNode(id);
  }
}

function useNodeState(id: string) {
  const onPath = useViewer((s) => s.path.nodes.has(id));
  const onB = useViewer((s) => s.compareB !== null && s.bPath.nodes.has(id));
  const selected = useViewer((s) => s.selection?.id === id);
  return { onPath, onB, selected };
}

function stateClass({ onPath, onB, selected }: ReturnType<typeof useNodeState>) {
  return `${onPath ? ' on-path' : ''}${onB ? ' on-b' : ''}${selected ? ' is-selected' : ''}`;
}

function barStyle(score: number): CSSProperties {
  const height = `${score === 0 ? 2 : (Math.abs(score) / 2) * 7}px`;
  return score >= 0 ? { height, bottom: '50%' } : { height, top: '50%' };
}

/** Tiny per-axis bars: the shape of an option's tradeoffs at a glance. */
export function Fingerprint({ option }: { option: Option }) {
  const priorities = useViewer((s) => s.graph?.priorities ?? []);
  const label = priorities
    .map((p) => `${p.label} ${formatScore(axisScore(option, p.axis))}`)
    .join(' · ');
  return (
    <span className="fingerprint" title={label} aria-label={label} role="img">
      {priorities.map((priority) => {
        const score = axisScore(option, priority.axis);
        return (
          <span key={priority.axis} className="fingerprint-cell">
            <span
              className={`fingerprint-bar ${score > 0 ? 'is-pos' : score < 0 ? 'is-neg' : 'is-zero'}`}
              style={barStyle(score)}
            />
          </span>
        );
      })}
    </span>
  );
}

export const OptionNode = memo(function OptionNode({ id }: NodeProps) {
  const option = useViewer((s) => s.index?.options.get(id));
  const index = useViewer((s) => s.index);
  const state = useNodeState(id);
  const mark = useViewer((s) => constraintMark(s, id));
  if (!option || !index) return null;
  const Icon = STATUS_ICON[option.status];
  const requires = index.constraints.filter((c) => c.from === id && c.kind === 'requires').length;
  const excludes = index.constraints.filter((c) => c.from === id && c.kind === 'excludes').length;
  const score = optionScore(index, option);
  const owner = index.decisions.get(index.decisionOf.get(id) ?? '');
  const position = owner ? owner.options.findIndex((o) => o.id === id) + 1 : 0;
  const placement = owner
    ? ` Option ${position} of ${owner.options.length} in ${owner.title}.`
    : '';
  const muted = option.status === 'dominated' || option.status === 'pruned';
  const body = (
    <div
      className={`fm-node fm-option status-${option.status}${stateClass(state)}${mark ? ` mark-${mark}` : ''}`}
      data-fm-node={id}
      tabIndex={0}
      role="button"
      aria-pressed={state.onPath}
      aria-label={`${option.title}. ${STATUS_LABEL[option.status]}.${state.onPath ? ' In the current universe.' : ''}${placement}`}
      onKeyDown={(event) => onActivateKey(event, id)}
    >
      <Handles />
      <div className="fm-option-head">
        <Icon className="fm-option-status-icon" size={14} strokeWidth={2.25} aria-hidden />
        <span className="fm-option-title">{option.title}</span>
      </div>
      <p className="fm-option-summary">{option.summary}</p>
      {option.status !== 'pruned' ? <span className="fm-port fm-port-out" aria-hidden /> : null}
      <div className="fm-option-foot">
        <span className="fm-option-meta">
          <span className={`fm-option-tag status-${option.status}`}>
            {STATUS_LABEL[option.status]}
          </span>
          <FidelityMeter level={option.fidelity} showLabel={false} />
          {requires > 0 ? (
            <span
              className="fm-option-constraint kind-requires"
              title="Requires other options (hover to see)"
            >
              <Link2 size={11} strokeWidth={2.4} aria-hidden />
              {requires > 1 ? requires : null}
            </span>
          ) : null}
          {excludes > 0 ? (
            <span
              className="fm-option-constraint kind-excludes"
              title="Excludes other options (hover to see)"
            >
              <Ban size={11} strokeWidth={2.4} aria-hidden />
              {excludes > 1 ? excludes : null}
            </span>
          ) : null}
        </span>
        <span className="fm-option-metrics">
          <Fingerprint option={option} />
          <span className={`fm-option-score ${score > 0 ? 'is-pos' : score < 0 ? 'is-neg' : ''}`}>
            {formatScore(score, 1)}
          </span>
        </span>
      </div>
    </div>
  );
  if (!muted || !option.statusReason) return body;
  return (
    <Tooltip
      side="top"
      content={
        <span className="tooltip-reason">
          <strong>{STATUS_LABEL[option.status]}</strong>
          {option.statusReason}
        </span>
      }
    >
      {body}
    </Tooltip>
  );
});

function guidePath(decision: Decision, position: number): string {
  const y = optionOffset(decision, position) + OPTION_SIZE.height / 2;
  const r = 6;
  return `M 0 ${GROUP.portY} L ${GROUP.guideX - r} ${GROUP.portY} Q ${GROUP.guideX} ${GROUP.portY} ${GROUP.guideX} ${GROUP.portY + r} L ${GROUP.guideX} ${y - r} Q ${GROUP.guideX} ${y} ${GROUP.guideX + r} ${y} L ${GROUP.insetLeft} ${y}`;
}

/** The decision column: its header plus guide lines from the incoming edge to each option. */
export const DecisionNode = memo(function DecisionNode({ id }: NodeProps) {
  const decision = useViewer((s) => s.index?.decisions.get(id));
  const unlockedBy = useViewer((s) =>
    decision?.appliesWhen
      ?.map((optionId) => s.index?.options.get(optionId)?.title ?? optionId)
      .join(' or '),
  );
  const chosen = useViewer((s) =>
    s.path.nodes.has(id) ? s.current?.universe.choices[id] : undefined,
  );
  const chosenB = useViewer((s) =>
    s.compareB && s.bPath.nodes.has(id) ? s.compareB.choices[id] : undefined,
  );
  // One of this decision's options has keyboard focus, so the arrow keys act on this decision.
  const current = useViewer(
    (s) => s.focused !== null && s.focused !== id && s.index?.decisionOf.get(s.focused) === id,
  );
  const state = useNodeState(id);
  if (!decision) return null;
  const conditional = decision.appliesWhen !== undefined;
  const height = groupHeight(decision);
  const chosenAt = decision.options.findIndex((o) => o.id === chosen);
  const chosenBAt = decision.options.findIndex((o) => o.id === chosenB);
  return (
    <div
      className={`fm-node fm-decision${conditional ? ' is-conditional' : ''}${current ? ' is-current' : ''}${stateClass(state)}`}
      data-fm-node={id}
      tabIndex={0}
      role="button"
      aria-label={`Decision: ${decision.title}. ${decision.question}`}
      onKeyDown={(event) => onActivateKey(event, id)}
    >
      <Handles />
      <svg className="fm-guides" width={GROUP_WIDTH} height={height} aria-hidden>
        {decision.options.map((option, i) => (
          <path
            key={option.id}
            d={guidePath(decision, i)}
            className={`fm-guide${option.status === 'pruned' ? ' to-pruned' : ''}`}
          />
        ))}
        {chosenBAt >= 0 && chosenBAt !== chosenAt ? (
          <path d={guidePath(decision, chosenBAt)} className="fm-guide on-b" />
        ) : null}
        {chosenAt >= 0 ? (
          <path d={guidePath(decision, chosenAt)} className="fm-guide on-path" />
        ) : null}
        <circle
          cx={1}
          cy={GROUP.portY + 1}
          r={4.5}
          className={`fm-port-in${chosenAt >= 0 ? ' on-path' : chosenBAt >= 0 ? ' on-b' : ''}${conditional ? ' is-conditional' : ''}`}
        />
      </svg>
      <div className="fm-decision-header" style={{ height: groupHeaderHeight(decision) }}>
        <div className="fm-decision-label">
          {conditional ? (
            <>
              <CornerDownRight size={12} strokeWidth={2.25} aria-hidden />
              <span className="fm-decision-condition">Only if {unlockedBy}</span>
            </>
          ) : (
            <>
              <Split size={12} strokeWidth={2.25} aria-hidden />
              <span>Decision</span>
            </>
          )}
        </div>
        <div className="fm-decision-title">{decision.title}</div>
        <div className="fm-decision-meta">
          <span className={`impact-dot impact-${decision.impact}`} aria-hidden />
          <span>{IMPACT_LABEL[decision.impact]}</span>
          <span className="sep" aria-hidden>
            ·
          </span>
          <span>{REVERSIBILITY_LABEL[decision.reversibility]}</span>
        </div>
      </div>
    </div>
  );
});

export const FeatureNode = memo(function FeatureNode({ id }: NodeProps) {
  const graph = useViewer((s) => s.graph);
  const state = useNodeState(id);
  if (!graph) return null;
  return (
    <div
      className={`fm-node fm-feature${stateClass(state)}`}
      data-fm-node={id}
      tabIndex={0}
      role="button"
      aria-label={`Feature: ${graph.feature.request}`}
      onKeyDown={(event) => onActivateKey(event, id)}
    >
      <Handles />
      <div className="fm-feature-label">
        <Target size={12} strokeWidth={2.25} aria-hidden />
        Feature
        {graph.repo ? <span className="fm-feature-repo">{graph.repo.name}</span> : null}
      </div>
      <p className="fm-feature-request">{graph.feature.request}</p>
    </div>
  );
});

export const EndNode = memo(function EndNode({ id }: NodeProps) {
  const summary = usePathSummary();
  const state = useNodeState(id);
  if (!summary) return null;
  const ordered = [
    ...summary.steps.filter((step) => step.change),
    ...summary.steps.filter((step) => !step.change),
  ];
  const preview = ordered.slice(0, 3);
  const gains = summary.gains.map((axis) => `${axis.label} ${formatScore(axis.score)}`).join(' · ');
  const costs = summary.costs.map((axis) => `${axis.label} ${formatScore(axis.score)}`).join(' · ');
  const warning = summary.missing.length
    ? `Missing: ${summary.missing.map((step) => step.decision.title).join(', ')}`
    : summary.violations.map((v) => v.message).join(' ') ||
      (summary.state === 'inconsistent' ? 'No consistent path found for these picks.' : '');
  const score = summary.score ? `Weighted score ${formatScore(summary.score.weighted, 2)}` : '';
  return (
    <div
      className={`fm-node fm-end${stateClass(state)}`}
      data-fm-node={id}
      tabIndex={0}
      role="button"
      aria-label={[
        'Path summary',
        summary.headline,
        ...preview.map((step) => step.option?.title ?? step.decision.title),
        score,
        warning,
        summary.flags,
      ]
        .filter(Boolean)
        .join('. ')}
      onKeyDown={(event) => onActivateKey(event, id)}
    >
      <Handles />
      <div className="fm-end-head">
        <span>
          <Flag size={12} strokeWidth={2.25} aria-hidden /> Path summary
        </span>
        {summary.score ? (
          <span title={[score, summary.standing].filter(Boolean).join(' · ')}>
            {formatScore(summary.score.weighted, 2)}
            {summary.rank !== undefined && summary.state !== 'only' ? ` · ${summary.standing}` : ''}
          </span>
        ) : null}
      </div>
      <strong className="fm-end-line fm-end-title" title={summary.headline}>
        {summary.headline}
      </strong>
      <div className="fm-end-choices">
        {preview.map(({ decision, option, change }) => (
          <div
            className={`fm-end-line${change ? ' is-changed' : ''}`}
            key={decision.id}
            title={`${decision.title}: ${option?.title ?? 'No available choice'}`}
          >
            <span aria-hidden>• </span>
            {option?.title ?? `${decision.title}: no choice`}
          </div>
        ))}
      </div>
      <div className="fm-end-line fm-end-more">
        {summary.steps.length > 3 ? `+${summary.steps.length - 3} more · ` : ''}
        {plural(summary.steps.length, summary.inactive.length ? 'applicable decision' : 'decision')}
      </div>
      <div className="fm-end-effects">
        {warning ? (
          <div className="fm-end-line fm-end-flags" title={warning}>
            {warning}
          </div>
        ) : (
          <>
            {gains ? (
              <div className="fm-end-line is-pos" title={`Net authored scores: ${gains}`}>
                ▲ {gains}
              </div>
            ) : null}
            {costs ? (
              <div className="fm-end-line is-neg" title={`Net authored scores: ${costs}`}>
                ▼ {costs}
              </div>
            ) : null}
          </>
        )}
      </div>
      {summary.flags ? (
        <div className="fm-end-line fm-end-flags" title={summary.flags}>
          {summary.flags}
        </div>
      ) : null}
    </div>
  );
});

export const nodeTypes = {
  feature: FeatureNode,
  decision: DecisionNode,
  option: OptionNode,
  end: EndNode,
};
