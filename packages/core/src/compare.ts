import { axisScore } from './dominance.js';
import type { GraphIndex } from './graph.js';
import { activeDecisions, scoreUniverse } from './universe.js';
import type { DecisionId, OptionId, Universe } from './types.js';

export type DecisionDiffKind = 'same' | 'different' | 'only-a' | 'only-b';

export interface DecisionDiff {
  decision: DecisionId;
  kind: DecisionDiffKind;
  a?: OptionId;
  b?: OptionId;
  /** Per-axis change when moving from A's option to B's option (non-zero entries only). */
  axisDeltas: { axis: string; delta: number }[];
}

export interface AxisComparison {
  axis: string;
  label: string;
  weight: number;
  a: number;
  b: number;
  delta: number;
}

export interface UniverseComparison {
  decisions: DecisionDiff[];
  axes: AxisComparison[];
  weighted: { a: number; b: number; delta: number };
  counts: { same: number; different: number; onlyA: number; onlyB: number };
}

/** Compare universe B against universe A, decision by decision and axis by axis. */
export function compareUniverses(index: GraphIndex, a: Universe, b: Universe): UniverseComparison {
  const activeA = new Set(activeDecisions(index, a.choices));
  const activeB = new Set(activeDecisions(index, b.choices));
  const decisions: DecisionDiff[] = [];
  const counts = { same: 0, different: 0, onlyA: 0, onlyB: 0 };

  for (const decision of index.sequence) {
    const inA = activeA.has(decision);
    const inB = activeB.has(decision);
    if (!inA && !inB) continue;
    const optionA = inA ? a.choices[decision] : undefined;
    const optionB = inB ? b.choices[decision] : undefined;
    let kind: DecisionDiffKind;
    if (inA && inB) kind = optionA === optionB ? 'same' : 'different';
    else kind = inA ? 'only-a' : 'only-b';
    if (kind === 'same') counts.same += 1;
    else if (kind === 'different') counts.different += 1;
    else if (kind === 'only-a') counts.onlyA += 1;
    else counts.onlyB += 1;

    const axisDeltas: DecisionDiff['axisDeltas'] = [];
    if (kind !== 'same') {
      const left = optionA === undefined ? undefined : index.options.get(optionA);
      const right = optionB === undefined ? undefined : index.options.get(optionB);
      for (const priority of index.priorities) {
        const delta =
          (right ? axisScore(right, priority.axis) : 0) -
          (left ? axisScore(left, priority.axis) : 0);
        if (delta !== 0) axisDeltas.push({ axis: priority.axis, delta });
      }
    }
    const diff: DecisionDiff = { decision, kind, axisDeltas };
    if (optionA !== undefined) diff.a = optionA;
    if (optionB !== undefined) diff.b = optionB;
    decisions.push(diff);
  }

  const scoreA = scoreUniverse(index, a);
  const scoreB = scoreUniverse(index, b);
  const axes = scoreA.axes.map((axisA, i) => {
    const axisB = scoreB.axes[i];
    const valueB = axisB?.score ?? 0;
    return {
      axis: axisA.axis,
      label: axisA.label,
      weight: axisA.weight,
      a: axisA.score,
      b: valueB,
      delta: valueB - axisA.score,
    };
  });

  return {
    decisions,
    axes,
    weighted: { a: scoreA.weighted, b: scoreB.weighted, delta: scoreB.weighted - scoreA.weighted },
    counts,
  };
}
