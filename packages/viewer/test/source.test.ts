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
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(current)),
  );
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

it.each(['file', 'example'] as const)(
  'keeps a %s opened while a refresh is pending',
  async (origin) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json(payload('initial'))),
    );
    const { bootstrap } = await import('../src/data/source');
    const { useViewer } = await import('../src/state/store');
    await bootstrap();
    let finish!: (response: Response) => void;
    const fetchPending = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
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
  },
);

it.each([
  ['ready', 'graph'],
  ['graph', 'ready'],
])('keeps the newest response when %s and %s overlap', async (first, second) => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(payload('initial'))),
  );
  const { bootstrap } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  await bootstrap();
  const pending: ((response: Response) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => pending.push(resolve))),
  );
  ServerEvents.current.dispatchEvent(new Event(first));
  ServerEvents.current.dispatchEvent(new Event(second));
  pending[1]!(Response.json(payload('newest')));
  await vi.waitFor(() => expect(useViewer.getState().payload).toEqual(payload('newest')));
  pending[0]!(Response.json(payload('older')));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(useViewer.getState().payload).toEqual(payload('newest'));
});

it('keeps a file opened while bootstrap is fetching', async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = resolve;
        }),
    ),
  );
  const { bootstrap, openFile } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  const boot = bootstrap();
  await openFile(new File(['{'], 'chosen.json'));
  finish(Response.json(payload('server')));
  await boot;
  expect(useViewer.getState().origin).toBe('file');
  expect(useViewer.getState().payload?.source.name).toBe('chosen.json');
});

it('keeps the latest file selection when reads overlap', async () => {
  const { openFile } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  const older = new File(['{'], 'older.json');
  let finish!: (text: string) => void;
  vi.spyOn(older, 'text').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = openFile(older);
  await openFile(new File(['{'], 'newest.json'));
  finish('{');
  await first;
  expect(useViewer.getState().payload?.source.name).toBe('newest.json');
});

it('finishes a file open even when a server event arrives during its read', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(payload('server'))),
  );
  const { bootstrap, openFile } = await import('../src/data/source');
  const { useViewer } = await import('../src/state/store');
  await bootstrap();
  const file = new File(['{'], 'chosen.json');
  let finish!: (text: string) => void;
  vi.spyOn(file, 'text').mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const opening = openFile(file);
  ServerEvents.current.dispatchEvent(new Event('graph'));
  finish('{');
  await opening;
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(useViewer.getState().origin).toBe('file');
  expect(useViewer.getState().payload?.source.name).toBe('chosen.json');
});
