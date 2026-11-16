import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GraphPayload } from '@forkmap/core';

class ServerEvents extends EventTarget {
  static current: ServerEvents;
  constructor() {
    super();
    ServerEvents.current = this;
  }
}

const payload = (name: string): GraphPayload => ({
  status: 'invalid',
  errors: [{ severity: 'error', path: '(file)', message: name }],
  warnings: [],
  source: { name },
});

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal('EventSource', ServerEvents);
  vi.stubGlobal('window', {
    location: { href: 'http://localhost/', search: '' },
    history: { replaceState: vi.fn() },
  });
});

afterEach(() => vi.unstubAllGlobals());

it('refreshes on initial ready, reconnect ready, and graph events', async () => {
  let current = payload('initial');
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(current)));
  const { bootstrap } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  await bootstrap();
  expect(useViewer.getState().payload).toEqual(current);
  const updates = [
    ['ready', 'connection gap'],
    ['ready', 'reconnected'],
    ['graph', 'saved'],
  ] as const;
  for (const [event, name] of updates) {
    current = payload(name);
    ServerEvents.current.dispatchEvent(new Event(event));
    await vi.waitFor(() => expect(useViewer.getState().payload).toEqual(current));
    expect(useViewer.getState().origin).toBe('server');
  }
});

it.each(['file', 'example'] as const)('keeps a %s opened while a refresh is pending', async (origin) => {
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(payload('initial'))));
  const { bootstrap } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  await bootstrap();
  let finish!: (response: Response) => void;
  const fetchPending = vi.fn(
    () => new Promise<Response>((resolve) => {
      finish = resolve;
    }),
  );
  vi.stubGlobal('fetch', fetchPending);
  ServerEvents.current.dispatchEvent(new Event('ready'));
  const selected = payload('selected');
  useViewer.getState().showPayload(selected, origin);
  finish(Response.json(payload('missed update')));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(useViewer.getState().payload).toEqual(selected);
  for (const event of ['ready', 'graph']) ServerEvents.current.dispatchEvent(new Event(event));
  expect(fetchPending).toHaveBeenCalledTimes(1);
  expect(useViewer.getState().origin).toBe(origin);
});
