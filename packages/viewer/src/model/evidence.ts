import { parseRepoReference, type Evidence } from '@forkmap/core';

/** Whether selecting evidence can open meaningful content in the side pane. */
export function canOpenEvidence(evidence: Evidence): boolean {
  if (evidence.kind === 'document') return evidence.url === undefined;
  if (evidence.kind === 'reasoning') return evidence.detail !== undefined;
  if (evidence.kind === 'repo') return parseRepoReference(evidence.ref) !== null;
  return false;
}
