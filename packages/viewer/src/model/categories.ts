import {
  CORE_CATEGORIES,
  CORE_CATEGORY_IDS,
  type CoreCategory,
  type Priority,
} from '@forkmap/core';

/** Tooltip text naming the universal category behind a project priority label. */
export function categoryTitle(category: CoreCategory): string {
  return `Universal category: ${CORE_CATEGORIES[category]}`;
}

/** A priority's own label, or undefined when it only restates its universal category's name. */
export function ownLabel(priority: Priority): string | undefined {
  return priority.label === CORE_CATEGORIES[priority.category] ? undefined : priority.label;
}

export interface CategoryPriorities {
  category: CoreCategory;
  label: string;
  priorities: Priority[];
}

/**
 * Lists each universal category once, in the fixed universal order, with the project priorities
 * mapped to it in authored order. Categories without a priority are omitted. Priorities are not
 * merged: each keeps its own label, weight and scores.
 */
export function prioritiesByCategory(priorities: readonly Priority[]): CategoryPriorities[] {
  return CORE_CATEGORY_IDS.map((category) => ({
    category,
    label: CORE_CATEGORIES[category],
    priorities: priorities.filter((p) => p.category === category),
  })).filter((group) => group.priorities.length > 0);
}
