import type { CoreCategory, Priority, Tradeoff } from '@forkmap/core';
import { prioritiesByCategory, type CategoryPriorities } from './categories';

export interface CategoryTradeoffRow {
  priority: Priority;
  tradeoff: Tradeoff;
}

export interface CategoryTradeoffs extends CategoryPriorities {
  rows: CategoryTradeoffRow[];
}

/**
 * Groups an option's tradeoffs under the same universal categories and authored priority order as
 * the feature overview. Priorities without a claim stay out of the outline and remain neutral.
 */
export function tradeoffsByCategory(
  priorities: readonly Priority[],
  tradeoffs: readonly Tradeoff[],
): CategoryTradeoffs[] {
  return prioritiesByCategory(priorities)
    .map((group) => ({
      ...group,
      rows: group.priorities.flatMap((priority) => {
        const tradeoff = tradeoffs.find((row) => row.axis === priority.axis);
        return tradeoff ? [{ priority, tradeoff }] : [];
      }),
    }))
    .filter((group) => group.rows.length > 0);
}

export type CategoryOutlineState = readonly CoreCategory[];

export type CategoryOutlineAction =
  | { type: 'set'; category: CoreCategory; open: boolean }
  | { type: 'set-all'; categories: readonly CoreCategory[]; open: boolean };

/** Starts with only the first used universal category open. */
export function initialCategoryOutline(categories: readonly CoreCategory[]): CategoryOutlineState {
  return categories[0] === undefined ? [] : [categories[0]];
}

/** Applies native details/summary and section-level expansion changes without losing group order. */
export function categoryOutlineReducer(
  state: CategoryOutlineState,
  action: CategoryOutlineAction,
): CategoryOutlineState {
  if (action.type === 'set-all') return action.open ? action.categories : [];
  const isOpen = state.includes(action.category);
  if (isOpen === action.open) return state;
  return action.open
    ? [...state, action.category]
    : state.filter((category) => category !== action.category);
}
