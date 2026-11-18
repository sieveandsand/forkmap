import { CORE_CATEGORY_IDS } from '@forkmap/core';
import { describe, expect, it } from 'vitest';
import { categoryTitle } from '../src/model/categories';

describe('categoryTitle', () => {
  it('names the universal category behind each project priority tooltip', () => {
    // Category names as published in the README's "Priority categories" section.
    expect(CORE_CATEGORY_IDS.map(categoryTitle)).toEqual([
      'Universal category: Correctness and safety',
      'Universal category: Performance',
      'Universal category: Resource footprint',
      'Universal category: Operability',
      'Universal category: Delivery effort',
      'Universal category: Risk',
    ]);
  });
});
