import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../src/server/server.js';

const examples = join(import.meta.dirname, '..', '..', '..', 'examples');

function rawGet(port: number, path: string, host = `127.0.0.1:${port}`) {
  return new Promise<{ status: number; body: string; headers: Record<string, unknown> }>(
    (resolve, reject) => {
      const req = request({ host: '127.0.0.1', port, path, headers: { host } }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body, headers: res.headers }));
      });
      req.on('error', reject);
      req.end();
    },
  );
}

describe('forkmap server', () => {
  let dir: string;
  let graphPath: string;
  let server: RunningServer;

  beforeEach(async () => {
    dir = mkdtempSync(join(tmpdir(), 'forkmap-test-'));
    const viewer = join(dir, 'viewer');
    mkdirSync(join(viewer, 'assets'), { recursive: true });
    writeFileSync(join(viewer, 'index.html'), '<!doctype html><title>viewer</title>');
    writeFileSync(join(viewer, 'assets', 'app-123.js'), 'console.log(1)');
    writeFileSync(join(dir, 'secret.txt'), 'top secret');
    graphPath = join(dir, 'graph.json');
    writeFileSync(graphPath, readFileSync(join(examples, 'caiman-growing-boards.forkmap.json')));
    server = await startServer({ graphPath, viewerDir: viewer, port: 0 });
  });

  afterEach(async () => {
    await server.close();
  });

  it('binds to loopback and serves the graph', async () => {
    expect(server.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(`${server.url}/api/graph`);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = (await response.json()) as {
      status: string;
      graph: { id: string };
      version: number;
    };
    expect(body.status).toBe('ok');
    expect(body.graph.id).toBe('caiman-growing-boards');
    expect(body.version).toBe(1);
  });

  it('serves only repository files through the evidence endpoint', async () => {
    mkdirSync(join(dir, 'src'));
    writeFileSync(join(dir, 'src', 'evidence.ts'), 'first\nsecond\nthird\n');
    const graph = JSON.parse(readFileSync(graphPath, 'utf8')) as {
      repo?: { name: string; path?: string };
    };
    graph.repo = { name: 'local', path: '.' };
    writeFileSync(graphPath, JSON.stringify(graph));
    await server.reload();

    const response = await fetch(`${server.url}/api/repo-file?path=src%2Fevidence.ts`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      path: 'src/evidence.ts',
      content: 'first\nsecond\nthird\n',
      totalLines: 4,
    });
    expect((await fetch(`${server.url}/api/repo-file?path=missing%20file`)).status).toBe(400);
    expect((await fetch(`${server.url}/api/repo-file?path=..%2Fsecret.txt`)).status).toBe(400);
    expect((await fetch(`${server.url}/api/repo-file?path=src%2Fmissing.ts`)).status).toBe(404);

    writeFileSync(join(dir, 'Makefile'), 'all:\n\t@echo evidence\n');
    const extensionless = await fetch(`${server.url}/api/repo-file?path=Makefile`);
    expect(extensionless.status).toBe(200);
    expect(await extensionless.json()).toMatchObject({ path: 'Makefile' });

    writeFileSync(join(dir, 'large.log'), Buffer.alloc(1_000_001, 97));
    expect((await fetch(`${server.url}/api/repo-file?path=large.log`)).status).toBe(413);
    expect(
      (await fetch(`${server.url}/api/repo-file?path=large.log`, { method: 'HEAD' })).status,
    ).toBe(413);
  });

  it('serves the viewer and assets but rejects missing routes', async () => {
    const index = await fetch(`${server.url}/`);
    expect(index.status).toBe(200);
    expect(index.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(index.headers.get('content-security-policy')).not.toContain('frame-src');
    expect(await index.text()).toContain('<title>viewer</title>');
    const route = await fetch(`${server.url}/some/client/route`);
    expect(route.status).toBe(404);
    const example = await fetch(`${server.url}/?example=caiman-growing-boards`);
    expect(example.status).toBe(200);
    expect(await example.text()).toContain('<title>viewer</title>');
    const asset = await fetch(`${server.url}/assets/app-123.js`);
    expect(asset.headers.get('content-type')).toContain('text/javascript');
    expect(asset.headers.get('cache-control')).toContain('immutable');
    expect((await fetch(`${server.url}/assets/missing.js`)).status).toBe(404);
  });

  it('rejects foreign Host headers to block DNS rebinding', async () => {
    const response = await rawGet(server.port, '/api/graph', 'evil.example:80');
    expect(response.status).toBe(403);
    const ok = await rawGet(server.port, '/api/graph', `localhost:${server.port}`);
    expect(ok.status).toBe(200);
  });

  it('never serves files outside the viewer directory', async () => {
    for (const path of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/..%2fsecret.txt',
      '/assets/..%2f..%2fsecret.txt',
    ]) {
      const response = await rawGet(server.port, path);
      expect(response.body).not.toContain('top secret');
    }
  });

  it('only allows GET and HEAD', async () => {
    const response = await fetch(`${server.url}/api/graph`, { method: 'POST' });
    expect(response.status).toBe(405);
  });

  it('reports invalid graphs as a payload instead of failing', async () => {
    writeFileSync(graphPath, '{ "schema": "forkmap.graph/v3" }');
    const payload = await server.reload();
    expect(payload.status).toBe('invalid');
    const body = (await (await fetch(`${server.url}/api/graph`)).json()) as {
      status: string;
      errors: { path: string }[];
      version: number;
    };
    expect(body.status).toBe('invalid');
    expect(body.errors.map((e) => e.path)).toContain('id');
    expect(body.version).toBe(2);
  });

  it('pushes a graph event to viewers when the file changes', async () => {
    const controller = new AbortController();
    const response = await fetch(`${server.url}/api/events`, { signal: controller.signal });
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const waitFor = async (needle: string) => {
      while (!text.includes(needle)) {
        const { value, done } = await reader.read();
        if (done) throw new Error('stream ended');
        text += decoder.decode(value);
      }
    };
    await waitFor('event: ready');
    const graph = JSON.parse(readFileSync(graphPath, 'utf8')) as { title: string };
    graph.title = 'Renamed';
    writeFileSync(graphPath, JSON.stringify(graph));
    await waitFor('event: graph');
    expect(text).toContain('"status":"ok"');
    controller.abort();
    const body = (await (await fetch(`${server.url}/api/graph`)).json()) as {
      graph: { title: string };
    };
    expect(body.graph.title).toBe('Renamed');
  });
});
