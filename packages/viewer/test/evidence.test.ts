import { describe, expect, it } from 'vitest';
import type { Evidence } from '@forkmap/core';
import { canOpenEvidence } from '../src/model/evidence';

it.each([
  { kind: 'document', ref: 'Design note' },
  { kind: 'document', ref: 'Web document', url: 'https://example.com/design' },
  {
    kind: 'reasoning',
    ref: 'Ordering argument',
    detail: { summary: 'Ordering is preserved.', steps: ['One stream orders writes.'] },
  },
  { kind: 'repo', ref: 'src/model.ts#L4-L8' },
] satisfies Evidence[])('opens $kind evidence in the side pane: $ref', (evidence) => {
  expect(canOpenEvidence(evidence)).toBe(true);
});

it('does not invent pane content for unsupported references', () => {
  expect(canOpenEvidence({ kind: 'reasoning', ref: 'Short assertion only' })).toBe(false);
  expect(canOpenEvidence({ kind: 'repo', ref: 'Unlocated allocation' })).toBe(false);
  expect(canOpenEvidence({ kind: 'spike', ref: 'prototype-1' })).toBe(false);
});

describe('linked external evidence without a side-pane view', () => {
  it('leaves spike and benchmark evidence to their existing external links', () => {
    expect(
      canOpenEvidence({ kind: 'benchmark', ref: 'Latency run', url: 'https://example.com/run' }),
    ).toBe(false);
  });
});
