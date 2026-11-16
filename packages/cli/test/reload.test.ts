import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type * as FsPromises from 'node:fs/promises';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { startServer } from '../src/server/server.js';

vi.mock('node:fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof FsPromises>();
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

it('publishes only the newest overlapping file reload', async () => {
  const graphPath = join(
    import.meta.dirname,
    '../../../examples/caiman-growing-boards.forkmap.json',
  );
  const graph = JSON.parse(readFileSync(graphPath, 'utf8')) as { title: string };
  const onReload = vi.fn();
  const server = await startServer({ graphPath, viewerDir: '.', port: 0, watch: false, onReload });
  try {
    let finishOlder!: (text: string) => void;
    let finishNewer!: (text: string) => void;
    vi.mocked(readFile)
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            finishOlder = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<string>((resolve) => {
            finishNewer = resolve;
          }),
      );
    const older = server.reload();
    const newer = server.reload();
    finishNewer(JSON.stringify({ ...graph, title: 'Newest' }));
    await newer;
    finishOlder(JSON.stringify({ ...graph, title: 'Older' }));
    await older;
    expect(server.payload()).toMatchObject({ status: 'ok', graph: { title: 'Newest' } });
    expect(onReload).toHaveBeenCalledTimes(1);
    const response = await fetch(`${server.url}/api/graph`);
    expect(await response.json()).toMatchObject({ version: 2, graph: { title: 'Newest' } });
  } finally {
    await server.close();
  }
});
