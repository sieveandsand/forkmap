import type { ForkGraph } from './types.js';

export interface RepoReference {
  /** Repository-relative file path. */
  path: string;
  /** One-based first line, when the reference names one. */
  line?: number;
  /** One-based inclusive last line, when the reference names a range. */
  endLine?: number;
  /** A non-line fragment, such as a Markdown heading anchor. */
  section?: string;
}

/**
 * Parse the repository reference convention: `path/to/file.ts#L12-L18`.
 * Descriptive section and parenthetical suffixes are not part of the path.
 */
export function parseRepoReference(ref: string): RepoReference | null {
  let value = ref.trim().split(/\s+§/, 1)[0] ?? '';
  value = value.replace(/\s+\([^)]*\)\s*$/, '').trim();
  let path = value;
  let line: number | undefined;
  let endLine: number | undefined;
  let section: string | undefined;
  const hash = value.indexOf('#');
  if (hash >= 0) {
    path = value.slice(0, hash);
    const fragment = value.slice(hash + 1);
    const lines = /^L([1-9]\d*)(?:-L?([1-9]\d*))?$/.exec(fragment);
    if (lines) {
      line = Number(lines[1]);
      endLine = lines[2] === undefined ? line : Number(lines[2]);
      if (!Number.isSafeInteger(line) || !Number.isSafeInteger(endLine) || endLine < line) {
        return null;
      }
    } else if (/^L\d/.test(fragment) || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(fragment)) {
      return null;
    } else {
      section = fragment;
    }
  }
  if (
    !path ||
    path.startsWith('/') ||
    /^[A-Za-z]:[\\/]/.test(path) ||
    path.includes('\\') ||
    path.includes('?') ||
    path.split('/').some((part) => !part || part === '.' || part === '..')
  ) {
    return null;
  }
  // A bare descriptive label is not enough information to invent a file destination.
  if (!path.includes('/') && !/\.[A-Za-z0-9]+$/.test(path) && /\s/.test(path)) return null;
  return {
    path,
    ...(line === undefined ? {} : { line }),
    ...(endLine === undefined ? {} : { endLine }),
    ...(section === undefined ? {} : { section }),
  };
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

/** Build a precise web destination only for repository hosts whose URL format is known. */
export function repoEvidenceUrl(repo: ForkGraph['repo'], reference: RepoReference): string | null {
  if (!repo?.url) return null;
  // Graph validation already checked the URL; keep core independent of DOM and Node URL types.
  const match = /^(https?):\/\/([^/?#]+)([^?#]*)/.exec(repo.url);
  if (!match) return null;
  const authority = match[2]!.toLowerCase();
  const host = authority.split(':')[0]!;
  const github = host === 'github.com' || host.startsWith('github.');
  const gitlab = host === 'gitlab.com' || host.startsWith('gitlab.');
  if (!github && !gitlab) return null;
  const root = match[3]!.replace(/\/+$/, '').replace(/\.git$/, '');
  const revision = encodePath(repo.ref?.trim() || 'HEAD');
  const path = encodePath(reference.path);
  const fragment = reference.line
    ? github
      ? `#L${reference.line}${reference.endLine !== reference.line ? `-L${reference.endLine}` : ''}`
      : `#L${reference.line}${reference.endLine !== reference.line ? `-${reference.endLine}` : ''}`
    : reference.section
      ? `#${reference.section}`
      : '';
  return `${match[1]}://${authority}${root}${gitlab ? '/-' : ''}/blob/${revision}/${path}${fragment}`;
}
