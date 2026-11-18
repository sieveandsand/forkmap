import { CORE_CATEGORIES, type CoreCategory } from '@forkmap/core';

/** Tooltip text naming the universal category behind a project priority label. */
export function categoryTitle(category: CoreCategory): string {
  return `Universal category: ${CORE_CATEGORIES[category]}`;
}
