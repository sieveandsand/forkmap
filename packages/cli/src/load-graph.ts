import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { payloadFromText, unreadablePayload, type GraphPayload } from '@forkmap/core';

/** Read and validate a graph file. Never throws: unreadable files become an invalid payload. */
export async function loadGraphFile(path: string): Promise<GraphPayload> {
  const absolute = resolve(path);
  const source = { name: basename(absolute), path: absolute };
  let text: string;
  try {
    text = await readFile(absolute, 'utf8');
  } catch (error) {
    const reason =
      error instanceof Error && 'code' in error && error.code === 'ENOENT'
        ? 'no such file'
        : error instanceof Error
          ? error.message
          : String(error);
    return unreadablePayload(source, reason);
  }
  return payloadFromText(text, source);
}
