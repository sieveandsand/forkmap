import type { ForkGraph } from './types.js';
import { parseGraphJson, type GraphIssue } from './validate.js';

/** Where a graph came from, for display. */
export interface GraphSource {
  /** File name or example name. */
  name: string;
  /** Absolute path on disk, when served from a file. */
  path?: string;
}

/**
 * What a forkmap server returns from `GET /api/graph`, and what the viewer renders: either a
 * valid graph, or the reasons it is not one.
 */
export type GraphPayload =
  | { status: 'ok'; graph: ForkGraph; warnings: GraphIssue[]; source: GraphSource }
  | { status: 'invalid'; errors: GraphIssue[]; warnings: GraphIssue[]; source: GraphSource };

export function payloadFromText(text: string, source: GraphSource): GraphPayload {
  const result = parseGraphJson(text);
  return result.ok
    ? { status: 'ok', graph: result.graph, warnings: result.warnings, source }
    : { status: 'invalid', errors: result.errors, warnings: result.warnings, source };
}

export function unreadablePayload(source: GraphSource, reason: string): GraphPayload {
  return {
    status: 'invalid',
    errors: [{ severity: 'error', path: '(file)', message: `Cannot read file: ${reason}` }],
    warnings: [],
    source,
  };
}
