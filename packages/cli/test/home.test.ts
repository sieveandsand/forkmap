import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverGraphs } from '../src/discover.js';
import { caiman, forkmap, keyless, tempDir } from './helpers.js';

function project() {
  const dir = tempDir();
  mkdirSync(join(dir, 'graphs', 'nested'), { recursive: true });
  mkdirSync(join(dir, 'node_modules', 'pkg'), { recursive: true });
  mkdirSync(join(dir, '.cache'), { recursive: true });
  writeFileSync(join(dir, 'graphs', 'keyless.forkmap.json'), readFileSync(keyless));
  writeFileSync(join(dir, 'graphs', 'nested', 'boards.forkmap.json'), readFileSync(caiman));
  writeFileSync(
    join(dir, 'broken.forkmap.json'),
    JSON.stringify({ schema: 'forkmap.graph/v3', title: 'Half written' }),
  );
  // Neither dependencies, hidden directories nor other JSON files are graphs to list.
  writeFileSync(join(dir, 'node_modules', 'pkg', 'dep.forkmap.json'), readFileSync(caiman));
  writeFileSync(join(dir, '.cache', 'copy.forkmap.json'), readFileSync(caiman));
  writeFileSync(join(dir, 'package.json'), '{}');
  return dir;
}

describe('forkmap (home view)', () => {
  it('identifies itself, then lists the graphs under the working directory', async () => {
    const dir = project();
    const result = await forkmap([], { cwd: dir, homeDir: '/nowhere' });
    expect(result.code).toBe(0);
    expect(result.stderr).toBe('');
    const output = result.toon();
    expect(output.bin).toBe('forkmap');
    expect(output.description).toMatch(/forkmap graphs \(\*\.forkmap\.json\)/);
    expect(output.graphs).toEqual([
      { file: 'broken.forkmap.json', title: 'Half written', status: 'invalid', issues: '4 errors' },
      {
        file: 'graphs/keyless.forkmap.json',
        title: 'S32K344 · Wireless keyless entry',
        status: 'valid',
        issues: '4 warnings',
      },
      {
        file: 'graphs/nested/boards.forkmap.json',
        title: 'Caiman · Growing boards',
        status: 'valid',
        issues: 'none',
      },
    ]);
    // An invalid graph puts validation first.
    expect(output.help).toEqual([
      "Run `forkmap validate <file>` to list a graph's errors and warnings",
      "Run `forkmap show <file>` for a graph's decisions and recommended universe",
      'Run `forkmap open <file>` to explore a graph in the browser viewer',
    ]);
  });

  it('collapses the home directory in the executable path', async () => {
    const result = await forkmap([], {
      bin: '/home/me/.local/bin/forkmap',
      cwd: tempDir(),
      homeDir: '/home/me',
    });
    expect(result.text).toMatch(/^bin: ~\/\.local\/bin\/forkmap\n/);
  });

  it('says definitively when there are no graphs', async () => {
    const dir = tempDir();
    writeFileSync(join(dir, 'graph.json'), readFileSync(caiman));
    const result = await forkmap([], { cwd: dir });
    expect(result.code).toBe(0);
    const output = result.toon();
    expect(output.graphs).toBe(`0 forkmap graphs (*.forkmap.json) found under ${dir}`);
    expect(output.help).toEqual([
      'Run `forkmap validate <path>` to check a graph file with another name',
      'Run `forkmap open <path>` to explore a graph file in the browser viewer',
    ]);
  });

  it('stops scanning a huge tree and says so', async () => {
    const dir = tempDir();
    for (let i = 0; i < 5; i++) mkdirSync(join(dir, `d${i}`, 'deep'), { recursive: true });
    writeFileSync(join(dir, 'd4', 'deep', 'late.forkmap.json'), readFileSync(caiman));
    writeFileSync(join(dir, 'top.forkmap.json'), readFileSync(caiman));
    // Breadth first: the shallow graph is found before the limit, the deep one is not.
    expect(await discoverGraphs(dir, 3)).toEqual({
      files: [join(dir, 'top.forkmap.json')],
      incomplete: true,
    });
    expect((await discoverGraphs(dir)).files).toHaveLength(2);
  });

  it('follows symlinked graph files but not symlinked directories', async () => {
    const dir = tempDir();
    const outside = tempDir();
    writeFileSync(join(outside, 'linked.forkmap.json'), readFileSync(caiman));
    symlinkSync(join(outside, 'linked.forkmap.json'), join(dir, 'linked.forkmap.json'));
    symlinkSync(outside, join(dir, 'outside'));
    expect((await discoverGraphs(dir)).files).toEqual([join(dir, 'linked.forkmap.json')]);
  });
});
