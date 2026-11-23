import { z } from 'zod';
import { CORE_CATEGORY_IDS } from './categories.js';

/** The schema literal every forkmap graph document carries. Bump it for breaking changes. */
export const GRAPH_SCHEMA_VERSION = 'forkmap.graph/v3';

const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const Id = z
  .string()
  .regex(
    ID_PATTERN,
    'ids start with a letter or digit and use only letters, digits, ".", "_" or "-"',
  );

const Text = z.string().trim().min(1, 'must not be empty');

export const EVIDENCE_KINDS = ['reasoning', 'repo', 'spike', 'benchmark', 'document'] as const;
export const FIDELITY_LEVELS = ['L0', 'L1', 'L2', 'L3'] as const;
export const OPTION_STATUSES = [
  'candidate',
  'recommended',
  'dominated',
  'pruned',
  'chosen',
] as const;
export const IMPACT_LEVELS = ['low', 'medium', 'high'] as const;
export const REVERSIBILITY_LEVELS = ['easy', 'moderate', 'hard', 'irreversible'] as const;
export const CONSTRAINT_KINDS = ['requires', 'excludes'] as const;
export const CONCERN_KINDS = ['failureModes', 'operations', 'security', 'migration'] as const;

export const MeasurementSchema = z.strictObject({
  label: Text,
  value: z.union([z.number(), Text]),
  unit: z.string().optional(),
});

export const ReasoningDetailSchema = z.strictObject({
  summary: Text,
  /** Ordered premises and inference steps that support the evidence summary. */
  steps: z.array(Text).min(1, 'detailed reasoning needs at least one step'),
  assumptions: z.array(Text).optional(),
  limitations: z.array(Text).optional(),
});

export const EvidenceSchema = z.strictObject({
  kind: z.enum(EVIDENCE_KINDS),
  /** A document section, or a repo-relative path with optional `#L12-L18` line range. */
  ref: Text,
  note: z.string().optional(),
  url: z.url().optional(),
  /** A longer, structured explanation that reasoning evidence can open in the viewer. */
  detail: ReasoningDetailSchema.optional(),
  /** Measured values, filled by L2 spikes and benchmarks (lines changed, latency, tests passing...). */
  measurements: z.array(MeasurementSchema).optional(),
});

export const TradeoffSchema = z.strictObject({
  /** A priority axis id from the graph's `priorities`. */
  axis: Id,
  /** Effect of this option on the axis, from -2 (strongly worse) to +2 (strongly better). */
  score: z.number().int().min(-2).max(2),
  claim: Text,
  evidence: z.array(EvidenceSchema).min(1, 'every tradeoff needs at least one piece of evidence'),
});

export const ConcernsSchema = z.strictObject({
  failureModes: z.array(Text).optional(),
  operations: z.array(Text).optional(),
  security: z.array(Text).optional(),
  migration: z.array(Text).optional(),
});

/** A deliberately scoped measurement: no unit inference or accumulation across decisions. */
export const BudgetMeasurementSchema = z.strictObject({
  metric: Id,
  value: z.number().finite(),
  unit: Text,
  basis: z.enum(['measured', 'documented', 'estimate']),
  evidence: z.array(EvidenceSchema).min(1),
});
export const BudgetSchema = z.strictObject({
  id: Id,
  label: Text,
  axis: Id,
  decision: Id,
  metric: Id,
  operator: z.enum(['<=', '>=']),
  value: z.number().finite(),
  unit: Text,
  description: Text,
});

export const OptionSchema = z.strictObject({
  id: Id,
  title: Text,
  summary: Text,
  fidelity: z.enum(FIDELITY_LEVELS),
  status: z.enum(OPTION_STATUSES),
  /** Why the option has its status. Required for dominated and pruned options. */
  statusReason: z.string().optional(),
  /** Option ids in the same decision that beat this one on every axis. */
  dominatedBy: z.array(Id).optional(),
  tradeoffs: z.array(TradeoffSchema),
  measurements: z.array(BudgetMeasurementSchema).optional(),
  concerns: ConcernsSchema.optional(),
});

export const DecisionSchema = z.strictObject({
  id: Id,
  title: Text,
  question: Text,
  whyItMatters: Text,
  impact: z.enum(IMPACT_LEVELS),
  reversibility: z.enum(REVERSIBILITY_LEVELS),
  /**
   * Makes the decision conditional: it only applies when one of these options is chosen.
   * All listed options must belong to one other decision.
   */
  appliesWhen: z.array(Id).min(1).optional(),
  options: z.array(OptionSchema).min(2, 'a decision needs at least two options to branch on'),
});

export const ConstraintSchema = z.strictObject({
  id: Id.optional(),
  /**
   * `requires`: choosing `from` needs at least one of `to` in the same universe.
   * `excludes`: choosing `from` rules out every option in `to`.
   */
  kind: z.enum(CONSTRAINT_KINDS),
  from: Id,
  to: z.array(Id).min(1),
  reason: Text,
});

export const PrioritySchema = z.strictObject({
  axis: Id,
  category: z.enum(CORE_CATEGORY_IDS),
  label: Text,
  /** Relative weight; universes are ranked by the weighted sum of tradeoff scores. */
  weight: z.number().positive().max(100),
  description: z.string().optional(),
});

export const DefaultSchema = z.strictObject({
  /** A low-impact or easily reversed choice that does not branch. */
  topic: Text,
  choice: Text,
  rationale: z.string().optional(),
});

export const GraphSchema = z.strictObject({
  schema: z.literal(GRAPH_SCHEMA_VERSION, {
    error: `expected "${GRAPH_SCHEMA_VERSION}"`,
  }),
  id: Id,
  title: Text,
  feature: z.strictObject({
    request: Text,
    context: z.string().optional(),
  }),
  repo: z
    .strictObject({
      name: Text,
      path: z.string().optional(),
      url: z.url().optional(),
      ref: z.string().optional(),
    })
    .optional(),
  budgets: z.array(BudgetSchema).optional(),
  priorities: z.array(PrioritySchema).min(1, 'at least one priority axis is required'),
  decisions: z.array(DecisionSchema).min(1, 'at least one decision is required'),
  constraints: z.array(ConstraintSchema).optional(),
  defaults: z.array(DefaultSchema).optional(),
  meta: z
    .strictObject({
      createdAt: z.string().optional(),
      updatedAt: z.string().optional(),
      generator: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
});
