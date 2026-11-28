import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { decode } from '@toon-format/toon';
import { describe, expect, it, vi } from 'vitest';
import { run } from '../src/program.js';
import { caiman, capture, forkmap, HOME, tempDir } from './helpers.js';

/** Start `forkmap open`, wait for its startup output, and return a way to stop it. */
async function open(args: string[], cwd?: string) {
  const io = capture();
  const exit = run(['node', 'forkmap', 'open', ...args], io, {
    homeDir: HOME,
    ...(cwd ? { cwd } : {}),
  });
  await vi.waitFor(() => expect(io.stdout.length).toBeGreaterThan(0), { timeout: 5000 });
  const output = decode(io.stdout.join('\n')) as {
    viewer: Record<string, unknown> & { url: string };
    help: string[];
  };
  const stop = async () => {
    process.emit('SIGINT');
    return exit;
  };
  return { io, output, stop };
}

describe('forkmap open', () => {
  it('reports the viewer on stdout, serves the graph, and exits 0 when interrupted', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'boards.forkmap.json'), readFileSync(caiman));
    const { io, output, stop } = await open(
      ['boards.forkmap.json', '--no-open', '--port', '0'],
      dir,
    );
    expect(output.viewer).toMatchObject({
      url: expect.stringMatching(/^http:\/\/127\.0\.0\.1:\d+$/),
      graph: 'boards.forkmap.json',
      title: 'Caiman · Growing boards',
      status: 'valid',
      errors: 0,
      warnings: 0,
      decisions: 4,
      universes: 45,
      browser: 'not opened (--no-open)',
      watch: 'on',
    });
    expect(output.help).toContain(
      'Run `forkmap validate boards.forkmap.json` after editing; the viewer reloads on save',
    );
    const response = await fetch(`${output.viewer.url}/api/graph`);
    expect(await response.json()).toMatchObject({
      status: 'ok',
      graph: { id: 'caiman-growing-boards' },
    });

    // Reloads are a log for the person at the terminal: stderr only.
    writeFileSync(join(dir, 'boards.forkmap.json'), '{ "broken": ');
    await vi.waitFor(() => expect(io.stderr.join('\n')).toContain('reloaded boards.forkmap.json'), {
      timeout: 5000,
    });
    expect(io.stdout).toHaveLength(1);
    expect(await stop()).toBe(0);
  });

  it('serves an invalid graph and says how to see its errors', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'bad.forkmap.json'), '{}');
    const { output, stop } = await open(
      ['bad.forkmap.json', '--no-open', '-p', '0', '--no-watch'],
      dir,
    );
    expect(output.viewer).toMatchObject({ status: 'invalid', title: null, watch: 'off' });
    expect(output.viewer.errors).toBeGreaterThan(0);
    expect(output.help).toContain(
      'Run `forkmap validate bad.forkmap.json` to list the errors; the viewer shows them until the file is fixed',
    );
    expect(await stop()).toBe(0);
  });

  it('fails with a structured error when the requested port is taken', async () => {
    const blocker = createServer();
    await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve));
    const port = (blocker.address() as { port: number }).port;
    try {
      const result = await forkmap(['open', caiman, '--no-open', '--port', String(port)]);
      expect(result.code).toBe(1);
      expect(result.toon()).toEqual({
        error: `Port ${port} is already in use`,
        code: 'PORT_IN_USE',
        help: [
          `Run \`forkmap open ${caiman} --port 0\` to listen on any free port`,
          'Omit --port to try 4870 and fall back to a free port',
        ],
      });
    } finally {
      await new Promise((resolve) => blocker.close(resolve));
    }
  });
});
