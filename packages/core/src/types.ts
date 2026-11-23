import type { z } from 'zod';
import type {
  BudgetSchema,
  BudgetMeasurementSchema,
  CONCERN_KINDS,
  ConstraintSchema,
  DecisionSchema,
  DefaultSchema,
  EVIDENCE_KINDS,
  EvidenceSchema,
  FIDELITY_LEVELS,
  GraphSchema,
  IMPACT_LEVELS,
  MeasurementSchema,
  OPTION_STATUSES,
  OptionSchema,
  PrioritySchema,
  ReasoningDetailSchema,
  REVERSIBILITY_LEVELS,
  TradeoffSchema,
} from './schema.js';

export type Budget = z.infer<typeof BudgetSchema>;
export type BudgetMeasurement = z.infer<typeof BudgetMeasurementSchema>;
export type ForkGraph = z.infer<typeof GraphSchema>;
export type Decision = z.infer<typeof DecisionSchema>;
export type Option = z.infer<typeof OptionSchema>;
export type Tradeoff = z.infer<typeof TradeoffSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type ReasoningDetail = z.infer<typeof ReasoningDetailSchema>;
export type Measurement = z.infer<typeof MeasurementSchema>;
export type Constraint = z.infer<typeof ConstraintSchema>;
export type Priority = z.infer<typeof PrioritySchema>;
export type CollapsedDefault = z.infer<typeof DefaultSchema>;

export type EvidenceKind = (typeof EVIDENCE_KINDS)[number];
export type FidelityLevel = (typeof FIDELITY_LEVELS)[number];
export type OptionStatus = (typeof OPTION_STATUSES)[number];
export type ImpactLevel = (typeof IMPACT_LEVELS)[number];
export type ReversibilityLevel = (typeof REVERSIBILITY_LEVELS)[number];
export type ConcernKind = (typeof CONCERN_KINDS)[number];

export type DecisionId = string;
export type OptionId = string;

/** One coherent path through the graph: the chosen option for every decision that applies. */
export interface Universe {
  choices: Record<DecisionId, OptionId>;
}
