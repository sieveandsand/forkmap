import type { z } from 'zod';
import { axisCatalog, DOMAIN_PACK_IDS, DOMAIN_PACKS } from './categories.js';
import { BUDGET_UNITS, checkOptionBudgets } from './budgets.js';
import { computeDominance } from './dominance.js';
import { indexGraph } from './graph.js';
import { GraphSchema } from './schema.js';
import type { ForkGraph } from './types.js';

export type IssueSeverity = 'error' | 'warning';

export interface GraphIssue {
  severity: IssueSeverity;
  /** Readable location, e.g. `decisions["d2"].options["allow-empty"].statusReason`. */
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; graph: ForkGraph; warnings: GraphIssue[] }
  | { ok: false; errors: GraphIssue[]; warnings: GraphIssue[] };

type PathSegment = string | number;

/** Validate an already-parsed JSON value as a forkmap graph. */
export function validateGraph(input: unknown): ValidationResult {
  const parsed = GraphSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => fromZodIssue(issue, input)),
      warnings: [],
    };
  }
  const graph = parsed.data;
  const errors: GraphIssue[] = [];
  const warnings: GraphIssue[] = [];
  checkSemantics(graph, errors, warnings);
  if (errors.length > 0) return { ok: false, errors, warnings };
  return { ok: true, graph, warnings };
}

/** Parse JSON text and validate it. JSON syntax errors are reported as issues, never thrown. */
export function parseGraphJson(text: string): ValidationResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      errors: [{ severity: 'error', path: '(file)', message: `Not valid JSON: ${reason}` }],
      warnings: [],
    };
  }
  return validateGraph(value);
}

export function formatIssues(issues: readonly GraphIssue[]): string {
  return issues.map((issue) => `  ${issue.severity}  ${issue.path}: ${issue.message}`).join('\n');
}

function fromZodIssue(issue: z.core.$ZodIssue, input: unknown): GraphIssue {
  const path = issue.path.filter((segment): segment is PathSegment => typeof segment !== 'symbol');
  let message = issue.message;
  if (issue.code === 'invalid_type' && valueAt(input, path) === undefined) {
    message = `is required (expected ${issue.expected})`;
  } else if (issue.code === 'invalid_value' && issue.values.length > 1) {
    const values = issue.values.map((value) => JSON.stringify(value));
    message = `must be one of ${values.slice(0, -1).join(', ')} or ${values[values.length - 1]}`;
  } else if (issue.code === 'unrecognized_keys') {
    const keys = issue.keys.map((key) => `"${key}"`).join(', ');
    message = `unknown ${issue.keys.length === 1 ? 'field' : 'fields'} ${keys}`;
  }
  return { severity: 'error', path: formatPath(path, input), message };
}

function valueAt(root: unknown, path: readonly PathSegment[]): unknown {
  let current: unknown = root;
  for (const segment of path) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<PathSegment, unknown>)[segment];
  }
  return current;
}

/** Render a path, naming array elements by their `id` when they have one. */
export function formatPath(path: readonly PathSegment[], root: unknown): string {
  if (path.length === 0) return '(root)';
  let out = '';
  let current: unknown = root;
  for (const segment of path) {
    const next =
      current !== null && typeof current === 'object'
        ? (current as Record<PathSegment, unknown>)[segment]
        : undefined;
    if (typeof segment === 'number') {
      const id =
        next !== null && typeof next === 'object' ? (next as { id?: unknown }).id : undefined;
      out += typeof id === 'string' && id.length > 0 ? `["${id}"]` : `[${segment}]`;
    } else {
      out += out.length === 0 ? segment : `.${segment}`;
    }
    current = next;
  }
  return out;
}

function checkSemantics(graph: ForkGraph, errors: GraphIssue[], warnings: GraphIssue[]): void {
  const error = (path: PathSegment[], message: string) =>
    errors.push({ severity: 'error', path: formatPath(path, graph), message });
  const warn = (path: PathSegment[], message: string) =>
    warnings.push({ severity: 'warning', path: formatPath(path, graph), message });

  const axes = new Set<string>();
  graph.priorities.forEach((priority, i) => {
    if (axes.has(priority.axis)) {
      error(['priorities', i, 'axis'], `duplicate priority axis "${priority.axis}"`);
    }
    axes.add(priority.axis);
    const known = axisCatalog(DOMAIN_PACK_IDS).find((item) => item.axis === priority.axis);
    if (known && priority.category && priority.category !== known.category) {
      error(['priorities', i, 'category'], `built-in axis maps to ${known.category}`);
    }
    for (const pack of DOMAIN_PACK_IDS) {
      if (
        DOMAIN_PACKS[pack].some((item) => item.axis === priority.axis) &&
        !graph.domainPacks?.includes(pack)
      ) {
        error(['priorities', i, 'axis'], `enable the ${pack} domain pack to use this axis`);
      }
    }
  });

  // Ids share one namespace across decisions and options so references are unambiguous.
  const seenIds = new Map<string, string>();
  const optionDecision = new Map<string, string>();
  const decisionIds = new Set<string>();
  graph.decisions.forEach((decision, di) => {
    const where = seenIds.get(decision.id);
    if (where) error(['decisions', di, 'id'], `id "${decision.id}" is already used by ${where}`);
    seenIds.set(decision.id, `decision "${decision.id}"`);
    decisionIds.add(decision.id);
    decision.options.forEach((option, oi) => {
      const taken = seenIds.get(option.id);
      if (taken) {
        error(
          ['decisions', di, 'options', oi, 'id'],
          `id "${option.id}" is already used by ${taken}`,
        );
      }
      seenIds.set(option.id, `option "${option.id}"`);
      optionDecision.set(option.id, decision.id);
    });
  });

  const budgetIds = new Set<string>();
  (graph.budgets ?? []).forEach((budget, bi) => {
    const at = (...rest: PathSegment[]): PathSegment[] => ['budgets', bi, ...rest];
    if (budgetIds.has(budget.id)) error(at('id'), 'duplicate budget id');
    budgetIds.add(budget.id);
    if (!axes.has(budget.axis)) error(at('axis'), 'must name a priority axis');
    if (!decisionIds.has(budget.decision)) error(at('decision'), 'must name a decision');
    if (!BUDGET_UNITS.includes(budget.unit))
      error(at('unit'), `unsupported budget unit; use one of ${BUDGET_UNITS.join(', ')}`);
  });

  graph.decisions.forEach((decision, di) => {
    let chosen = 0;
    let recommended = 0;
    decision.options.forEach((option, oi) => {
      const at = (...rest: PathSegment[]): PathSegment[] => [
        'decisions',
        di,
        'options',
        oi,
        ...rest,
      ];
      if (option.status === 'chosen') chosen += 1;
      if (option.status === 'recommended') recommended += 1;
      if (
        (option.status === 'pruned' || option.status === 'dominated') &&
        !option.statusReason?.trim()
      ) {
        error(at('statusReason'), `is required when status is "${option.status}"`);
      }
      if (option.dominatedBy) {
        if (option.status !== 'dominated') {
          warn(at('dominatedBy'), `is only meaningful when status is "dominated"`);
        }
        option.dominatedBy.forEach((ref, ri) => {
          if (ref === option.id) error(at('dominatedBy', ri), `an option cannot dominate itself`);
          else if (optionDecision.get(ref) !== decision.id) {
            error(at('dominatedBy', ri), `"${ref}" is not an option of decision "${decision.id}"`);
          }
        });
      }
      const metricsSeen = new Set<string>();
      option.measurements?.forEach((measurement, mi) => {
        if (metricsSeen.has(measurement.metric))
          error(at('measurements', mi, 'metric'), 'duplicate metric on this option');
        metricsSeen.add(measurement.metric);
        if (
          measurement.basis === 'measured' &&
          !measurement.evidence.some((e) => e.kind === 'spike' || e.kind === 'benchmark')
        ) {
          error(
            at('measurements', mi, 'evidence'),
            'measured values need spike or benchmark evidence',
          );
        }
        if (
          measurement.basis === 'documented' &&
          !measurement.evidence.some((e) => e.kind === 'document' || e.kind === 'repo')
        ) {
          error(
            at('measurements', mi, 'evidence'),
            'documented values need document or repo evidence',
          );
        }
      });
      for (const check of checkOptionBudgets(graph, decision.id, option)) {
        if (check.status === 'unknown') warn(at('measurements'), check.reason);
        if (check.status === 'exceeded')
          warn(at('measurements'), `Pruned by budget: ${check.reason}`);
      }
      const axesSeen = new Set<string>();
      option.tradeoffs.forEach((tradeoff, ti) => {
        if (!axes.has(tradeoff.axis)) {
          error(
            at('tradeoffs', ti, 'axis'),
            `"${tradeoff.axis}" is not a priority axis (known: ${[...axes].join(', ')})`,
          );
        }
        if (axesSeen.has(tradeoff.axis)) {
          error(
            at('tradeoffs', ti, 'axis'),
            `axis "${tradeoff.axis}" already has a tradeoff on this option`,
          );
        }
        axesSeen.add(tradeoff.axis);
      });
    });
    if (chosen > 1)
      error(['decisions', di], `has ${chosen} chosen options; at most one can be chosen`);
    if (recommended > 1) {
      error(['decisions', di], `has ${recommended} recommended options; recommend at most one`);
    }
    if (decision.options.every((option) => option.status === 'pruned')) {
      warn(
        ['decisions', di],
        'every option is pruned, so no universe can pass through this decision',
      );
    }

    if (decision.appliesWhen) {
      const parents = new Set<string>();
      decision.appliesWhen.forEach((ref, ri) => {
        const owner = optionDecision.get(ref);
        if (owner === undefined) {
          error(['decisions', di, 'appliesWhen', ri], `"${ref}" is not an option id`);
        } else if (owner === decision.id) {
          error(
            ['decisions', di, 'appliesWhen', ri],
            `a decision cannot depend on its own option "${ref}"`,
          );
        } else {
          parents.add(owner);
        }
      });
      if (parents.size > 1) {
        error(
          ['decisions', di, 'appliesWhen'],
          `all options must belong to one decision (found ${[...parents].map((p) => `"${p}"`).join(', ')})`,
        );
      }
    }
  });

  // Conditional decisions must form a tree: walking parents may never return to the start.
  if (errors.length === 0) {
    const index = indexGraph(graph);
    graph.decisions.forEach((decision, di) => {
      const trail = [decision.id];
      const seen = new Set(trail);
      let current = index.parentOf.get(decision.id);
      while (current !== undefined && !seen.has(current)) {
        trail.push(current);
        seen.add(current);
        current = index.parentOf.get(current);
      }
      if (current === decision.id) {
        error(
          ['decisions', di, 'appliesWhen'],
          `conditional decisions form a cycle: ${[...trail, current].join(' → ')}`,
        );
      }
    });
    graph.decisions.forEach((decision, di) => {
      if (!decision.appliesWhen) return;
      const live = decision.appliesWhen.filter(
        (ref) => index.options.get(ref)?.status !== 'pruned',
      );
      if (live.length === 0) {
        warn(
          ['decisions', di, 'appliesWhen'],
          'every option that unlocks this decision is pruned, so it never applies',
        );
      }
    });
  }

  const constraintIds = new Set<string>();
  (graph.constraints ?? []).forEach((constraint, ci) => {
    const at = (...rest: PathSegment[]): PathSegment[] => ['constraints', ci, ...rest];
    if (constraint.id !== undefined) {
      if (constraintIds.has(constraint.id))
        error(at('id'), `duplicate constraint id "${constraint.id}"`);
      constraintIds.add(constraint.id);
    }
    const fromDecision = optionDecision.get(constraint.from);
    if (fromDecision === undefined) {
      error(
        at('from'),
        decisionIds.has(constraint.from)
          ? `"${constraint.from}" is a decision; constraints connect options`
          : `"${constraint.from}" is not an option id`,
      );
    }
    constraint.to.forEach((ref, ri) => {
      const toDecision = optionDecision.get(ref);
      if (toDecision === undefined) {
        error(
          at('to', ri),
          decisionIds.has(ref)
            ? `"${ref}" is a decision; constraints connect options`
            : `"${ref}" is not an option id`,
        );
      } else if (ref === constraint.from) {
        error(at('to', ri), 'an option cannot constrain itself');
      } else if (toDecision === fromDecision) {
        error(
          at('to', ri),
          `"${ref}" is in the same decision as "${constraint.from}"; options of one decision already exclude each other`,
        );
      }
    });
  });

  if (errors.length === 0) {
    for (const finding of computeDominance(graph)) {
      const decisionIndex = graph.decisions.findIndex((d) => d.id === finding.decision);
      const decision = graph.decisions[decisionIndex];
      if (!decision) continue;
      const optionIndex = decision.options.findIndex((o) => o.id === finding.option);
      const option = decision.options[optionIndex];
      if (!option || option.status !== 'candidate') continue;
      warn(
        ['decisions', decisionIndex, 'options', optionIndex, 'status'],
        `scores no better than ${finding.by.map((id) => `"${id}"`).join(', ')} on every axis; consider marking it dominated`,
      );
    }
  }
}
