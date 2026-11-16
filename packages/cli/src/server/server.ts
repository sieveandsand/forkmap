import { watch, type FSWatcher } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename, dirname, resolve } from 'node:path';
import type { GraphPayload } from '@forkmap/core';
import { loadGraphFile } from '../load-graph.js';
import { VERSION } from '../version.js';
import { HTML_SECURITY_HEADERS, serveStatic } from './static.js';

export const DEFAULT_PORT = 4870;
/** forkmap only ever listens on loopback. */
export const HOST = '127.0.0.1';

export interface ServerOptions {
  graphPath: string;
  viewerDir: string;
  /** Port to listen on. When omitted, tries {@link DEFAULT_PORT} and falls back to a free port. */
  port?: number;
  /** Reload and notify viewers when the graph file changes. Defaults to true. */
  watch?: boolean;
  onReload?: (payload: GraphPayload) => void;
}

export interface RunningServer {
  url: string;
  port: number;
  /** The graph as last loaded. */
  payload: () => GraphPayload;
  /** Re-read the graph file and notify connected viewers. */
  reload: () => Promise<GraphPayload>;
  close: () => Promise<void>;
}

const BASE_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function sendJson(res: ServerResponse, status: number, body: unknown, method: string): void {
  res.writeHead(status, {
    ...BASE_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(method === 'HEAD' ? undefined : JSON.stringify(body));
}

function sendText(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { ...BASE_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

function listen(server: Server, port: number): Promise<number> {
  return new Promise((resolveListen, reject) => {
    const onError = (error: Error) => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = () => {
      server.off('error', onError);
      resolveListen((server.address() as AddressInfo).port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, HOST);
  });
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const graphPath = resolve(options.graphPath);
  const viewerDir = resolve(options.viewerDir);
  let payload = await loadGraphFile(graphPath);
  let version = 1;
  const clients = new Set<ServerResponse>();
  let allowedHosts = new Set<string>();

  const broadcast = (event: string, data: unknown) => {
    const message = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of clients) client.write(message);
  };

  const reload = async (): Promise<GraphPayload> => {
    payload = await loadGraphFile(graphPath);
    version += 1;
    broadcast('graph', { version, status: payload.status });
    options.onReload?.(payload);
    return payload;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? 'GET';
    // Reject DNS-rebinding attempts: only loopback host names may talk to this server.
    if (!allowedHosts.has((req.headers.host ?? '').toLowerCase())) {
      sendText(res, 403, 'Forbidden host');
      return;
    }
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      sendText(res, 405, 'Method not allowed');
      return;
    }
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;

    if (path === '/api/graph') {
      sendJson(res, 200, { ...payload, version }, method);
      return;
    }
    if (path === '/api/health') {
      sendJson(res, 200, { ok: true, version: VERSION }, method);
      return;
    }
    if (path === '/api/events') {
      res.writeHead(200, {
        ...BASE_HEADERS,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        Connection: 'keep-alive',
      });
      res.write(`retry: 1000\nevent: ready\ndata: ${JSON.stringify({ version })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (path.startsWith('/api/')) {
      sendJson(res, 404, { error: 'Not found' }, method);
      return;
    }
    if (await serveStatic(viewerDir, path, method, res)) return;
    if (path === '/' || path === '/index.html') {
      res.writeHead(503, {
        ...BASE_HEADERS,
        ...HTML_SECURITY_HEADERS,
        'Content-Type': 'text/plain; charset=utf-8',
      });
      res.end(`forkmap viewer assets were not found in ${viewerDir}. Run \`pnpm build\` first.`);
      return;
    }
    sendText(res, 404, 'Not found');
  };

  const server = createServer((req, res) => {
    handle(req, res).catch((error: unknown) => {
      if (!res.headersSent) sendText(res, 500, 'Internal error');
      else res.end();
      console.error(error);
    });
  });

  let port: number;
  if (options.port !== undefined) {
    port = await listen(server, options.port);
  } else {
    try {
      port = await listen(server, DEFAULT_PORT);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw error;
      port = await listen(server, 0);
    }
  }
  allowedHosts = new Set([`${HOST}:${port}`, `localhost:${port}`]);

  const heartbeat = setInterval(() => {
    for (const client of clients) client.write(': keep-alive\n\n');
  }, 25_000);
  heartbeat.unref();

  let watcher: FSWatcher | undefined;
  if (options.watch !== false) {
    // Watch the directory: editors often replace the file, which would orphan a file watcher.
    let timer: NodeJS.Timeout | undefined;
    const name = basename(graphPath);
    try {
      watcher = watch(dirname(graphPath), (_event, changed) => {
        if (changed !== null && changed.toString() !== name) return;
        clearTimeout(timer);
        timer = setTimeout(() => void reload(), 120);
      });
      watcher.on('error', () => watcher?.close());
    } catch {
      watcher = undefined;
    }
  }

  return {
    url: `http://${HOST}:${port}`,
    port,
    payload: () => payload,
    reload,
    close: async () => {
      clearInterval(heartbeat);
      watcher?.close();
      for (const client of clients) client.end();
      clients.clear();
      const closed = new Promise<void>((resolveClose) => server.close(() => resolveClose()));
      server.closeAllConnections();
      await closed;
    },
  };
}
