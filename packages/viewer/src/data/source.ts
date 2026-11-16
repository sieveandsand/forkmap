import { payloadFromText, type GraphPayload } from '@forkmap/core';
import { useViewer } from '../state/store';
import { loadExample } from './examples';

let events: EventSource | null = null;
let loadRequest = 0;
let serverRequest = 0;

function setExampleParam(id: string | null): void {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set('example', id);
  else url.searchParams.delete('example');
  window.history.replaceState(null, '', url);
}

async function fetchServerPayload(): Promise<GraphPayload | null> {
  try {
    const response = await fetch('/api/graph', { headers: { Accept: 'application/json' } });
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json'))
      return null;
    return (await response.json()) as GraphPayload;
  } catch {
    return null;
  }
}

function subscribeToServer(): void {
  if (events || typeof EventSource === 'undefined') return;
  events = new EventSource('/api/events');
  const refresh = () => {
    if (useViewer.getState().origin !== 'server') return;
    const request = ++serverRequest;
    const source = loadRequest;
    void fetchServerPayload().then((payload) => {
      const viewer = useViewer.getState();
      if (
        request === serverRequest &&
        source === loadRequest &&
        payload &&
        viewer.origin === 'server'
      ) {
        viewer.showPayload(payload, 'server', { live: true });
      }
    });
  };
  events.addEventListener('ready', refresh);
  events.addEventListener('graph', refresh);
}

/** Decide what to show first: an example from the URL, the server's graph, or the empty state. */
export async function bootstrap(): Promise<void> {
  const example = new URLSearchParams(window.location.search).get('example');
  if (example) {
    if (await openExample(example)) return;
  }
  const request = ++loadRequest;
  const server = ++serverRequest;
  const payload = await fetchServerPayload();
  if (request !== loadRequest || server !== serverRequest) return;
  if (payload) {
    useViewer.getState().showPayload(payload, 'server');
    subscribeToServer();
    return;
  }
  useViewer.getState().showEmpty();
}

export async function openExample(id: string): Promise<boolean> {
  const request = ++loadRequest;
  const payload = await loadExample(id);
  if (request !== loadRequest) return true;
  if (!payload) {
    useViewer.getState().notify(`No example named "${id}".`);
    return false;
  }
  setExampleParam(id);
  useViewer.getState().showPayload(payload, 'example');
  return true;
}

export async function openFile(file: File): Promise<void> {
  const request = ++loadRequest;
  const text = await file.text();
  if (request !== loadRequest) return;
  setExampleParam(null);
  useViewer.getState().showPayload(payloadFromText(text, { name: file.name }), 'file');
}
