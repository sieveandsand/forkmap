import { CORE_CATEGORIES, type CoreCategory } from '@forkmap/core';

export interface CategoryGroup<T> {
  category: CoreCategory;
  label: string;
  items: T[];
}

/**
 * Groups project priorities (or rows derived from them) under their universal category, so each
 * category is named once. Groups follow the first appearance of their category and items keep
 * their authored order, so the author's priority order survives within and across groups.
 */
export function groupByCategory<T>(
  items: readonly T[],
  categoryOf: (item: T) => CoreCategory,
): CategoryGroup<T>[] {
  const groups = new Map<CoreCategory, CategoryGroup<T>>();
  for (const item of items) {
    const category = categoryOf(item);
    let group = groups.get(category);
    if (!group) {
      group = { category, label: CORE_CATEGORIES[category], items: [] };
      groups.set(category, group);
    }
    group.items.push(item);
  }
  return [...groups.values()];
}

/** Tooltip text naming the universal category of a project priority. */
export function categoryTitle(category: CoreCategory): string {
  return `Universal category: ${CORE_CATEGORIES[category]}`;
}
