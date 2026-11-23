import { parseRepoReference, type Evidence } from '@forkmap/core';

/** Whether selecting evidence can open meaningful content in the side pane. */
export function canOpenEvidence(evidence: Evidence): boolean {
  if (evidence.kind === 'document') return evidence.url === undefined;
  if (evidence.kind === 'reasoning') return evidence.detail !== undefined;
  if (evidence.kind === 'repo') return parseRepoReference(evidence.ref) !== null;
  return false;
}

export function markdownSectionLine(content: string, section: string): number | undefined {
  const occurrences = new Map<string, number>();
  const lines = content.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const heading = /^[ \t]{0,3}#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(lines[index]!);
    if (!heading) continue;
    const slug = heading[1]!
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}\s_-]/gu, '')
      .trim()
      .replace(/\s+/g, '-');
    const occurrence = occurrences.get(slug) ?? 0;
    occurrences.set(slug, occurrence + 1);
    if (`${slug}${occurrence === 0 ? '' : `-${occurrence}`}` === section) return index + 1;
  }
  return undefined;
}
