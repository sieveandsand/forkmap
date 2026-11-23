import { describe, expect, it } from 'vitest';
import type { Evidence } from '@forkmap/core';
import { canOpenEvidence, markdownSectionLine } from '../src/model/evidence';

it.each([
  { kind: 'document', ref: 'Design note' },
  {
    kind: 'document',
    ref: 'Local design note',
    detail: { summary: 'The local note is available.', steps: ['Read the authored note.'] },
  },
  {
    kind: 'reasoning',
    ref: 'Ordering argument',
    detail: { summary: 'Ordering is preserved.', steps: ['One stream orders writes.'] },
  },
  { kind: 'repo', ref: 'src/model.ts#L4-L8' },
  { kind: 'repo', ref: 'Makefile' },
] satisfies Evidence[])('opens local $kind evidence in the side pane: $ref', (evidence) => {
  expect(canOpenEvidence(evidence)).toBe(true);
});

it('does not invent pane content for unsupported references', () => {
  expect(canOpenEvidence({ kind: 'reasoning', ref: 'Short assertion only' })).toBe(false);
  expect(canOpenEvidence({ kind: 'repo', ref: 'Unlocated allocation' })).toBe(false);
  expect(canOpenEvidence({ kind: 'spike', ref: 'prototype-1' })).toBe(false);
});

describe('local Markdown heading references', () => {
  it('locates the heading and duplicate-heading suffix represented by the fragment', () => {
    const content = [
      '# Design',
      '',
      '## Event buffer reservations',
      'First section.',
      '## Event buffer reservations',
      'Second section.',
    ].join('\n');
    expect(markdownSectionLine(content, 'event-buffer-reservations')).toBe(3);
    expect(markdownSectionLine(content, 'event-buffer-reservations-1')).toBe(5);
    expect(markdownSectionLine(content, 'missing-section')).toBeUndefined();
  });
});

describe('linked external evidence without a side-pane view', () => {
  it.each([
    {
      kind: 'document',
      ref: 'Web document',
      url: 'https://example.com/design',
      detail: { summary: 'Remote summary.', steps: ['Remote detail does not create a pane view.'] },
    },
    { kind: 'spike', ref: 'Prototype results', url: 'https://example.com/spike' },
    { kind: 'benchmark', ref: 'Latency run', url: 'https://example.com/run' },
  ] satisfies Evidence[])('leaves $kind evidence to its existing external link', (evidence) => {
    expect(canOpenEvidence(evidence)).toBe(false);
  });
});
