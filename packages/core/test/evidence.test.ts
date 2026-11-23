import { describe, expect, it } from 'vitest';
import { parseRepoReference, repoEvidenceUrl } from '../src/evidence.js';

describe('parseRepoReference', () => {
  it('preserves an exact inclusive line range', () => {
    expect(parseRepoReference('packages/viewer/src/App.tsx#L12-L18')).toEqual({
      path: 'packages/viewer/src/App.tsx',
      line: 12,
      endLine: 18,
    });
    expect(parseRepoReference('src/parser.ts#L7')).toEqual({
      path: 'src/parser.ts',
      line: 7,
      endLine: 7,
    });
    expect(parseRepoReference('src/parser.ts#L7-9')).toEqual({
      path: 'src/parser.ts',
      line: 7,
      endLine: 9,
    });
  });

  it('separates paths from descriptive and heading suffixes', () => {
    expect(parseRepoReference('docs/STORAGE.md §4 pin digests (I-4)')).toEqual({
      path: 'docs/STORAGE.md',
    });
    expect(parseRepoReference('configurations/models.py (board validation)')).toEqual({
      path: 'configurations/models.py',
    });
    expect(parseRepoReference('examples/design.md#event-buffer-reservations')).toEqual({
      path: 'examples/design.md',
      section: 'event-buffer-reservations',
    });
    expect(parseRepoReference('README.md')).toEqual({ path: 'README.md' });
    expect(parseRepoReference('Makefile')).toEqual({ path: 'Makefile' });
    expect(parseRepoReference('Dockerfile')).toEqual({ path: 'Dockerfile' });
    expect(parseRepoReference('LICENSE')).toEqual({ path: 'LICENSE' });
  });

  it('rejects missing paths, unsafe paths, and malformed or reversed ranges', () => {
    for (const ref of [
      'Architecture judgment; no file named',
      '../secret.ts#L1',
      '/etc/passwd#L1',
      'src/file.ts#L0',
      'src/file.ts#L18-L12',
      'src/file.ts#L1-Later',
      'src/file.ts#not a heading',
    ]) {
      expect(parseRepoReference(ref)).toBeNull();
    }
  });
});

describe('repoEvidenceUrl', () => {
  it('builds GitHub and GitLab destinations with exact line fragments', () => {
    const reference = parseRepoReference('packages/core/src/schema.ts#L42-L49')!;
    expect(
      repoEvidenceUrl(
        { name: 'forkmap', url: 'https://github.com/sieveandsand/forkmap', ref: 'main' },
        reference,
      ),
    ).toBe('https://github.com/sieveandsand/forkmap/blob/main/packages/core/src/schema.ts#L42-L49');
    expect(
      repoEvidenceUrl(
        { name: 'forkmap', url: 'https://gitlab.com/sieveandsand/forkmap.git', ref: 'next' },
        reference,
      ),
    ).toBe(
      'https://gitlab.com/sieveandsand/forkmap/-/blob/next/packages/core/src/schema.ts#L42-49',
    );
  });

  it('uses HEAD and preserves non-line fragments', () => {
    expect(
      repoEvidenceUrl(
        { name: 'forkmap', url: 'https://github.com/sieveandsand/forkmap' },
        parseRepoReference('examples/design.md#event-buffer-reservations')!,
      ),
    ).toBe(
      'https://github.com/sieveandsand/forkmap/blob/HEAD/examples/design.md#event-buffer-reservations',
    );
  });

  it('does not invent links without a supported repository remote', () => {
    const reference = parseRepoReference('src/file.ts#L1-L2')!;
    expect(repoEvidenceUrl(undefined, reference)).toBeNull();
    expect(repoEvidenceUrl({ name: 'local', path: '.' }, reference)).toBeNull();
    expect(
      repoEvidenceUrl({ name: 'docs', url: 'https://example.com/docs' }, reference),
    ).toBeNull();
  });
});
