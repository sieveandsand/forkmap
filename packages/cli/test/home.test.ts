import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, parse } from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverGraphs } from '../src/discover.js';
import { caiman, forkmap, keyless, tempDir } from './helpers.js';

/** A fresh git repository: discovery only scans inside one. */
function repository() {
  const dir = tempDir();
  mkdirSync(join(dir, '.git'));
  return dir;
}

function project() {
  const dir = repository();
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
    expect(output.help).toEqual([
      "Run `forkmap validate <file>` to list a graph's errors and warnings",
      'Run `forkmap open <file>` to explore a graph in the browser viewer',
    ]);
  });

  it('lists the graphs under a subdirectory of the repository', async () => {
    const dir = project();
    const result = await forkmap([], { cwd: join(dir, 'graphs', 'nested'), homeDir: '/nowhere' });
    expect(result.code).toBe(0);
    expect(result.toon().graphs).toEqual([
      {
        file: 'boards.forkmap.json',
        title: 'Caiman · Growing boards',
        status: 'valid',
        issues: 'none',
      },
    ]);
  });

  /** A directory that holds a graph the home view must not list. */
  function withGraph(dir: string): string {
    writeFileSync(join(dir, 'skipped.forkmap.json'), readFileSync(caiman));
    return dir;
  }

  it.each([
    [
      'outside a git repository',
      () => {
        const cwd = withGraph(tempDir());
        return { cwd, homeDir: '/nowhere', where: cwd };
      },
    ],
    [
      'in the home directory, even when it is a repository',
      () => {
        const homeDir = withGraph(repository());
        return { cwd: homeDir, homeDir, where: '~' };
      },
    ],
    [
      'below a home directory that is a repository',
      () => {
        const homeDir = repository();
        mkdirSync(join(homeDir, 'notes'));
        return { cwd: withGraph(join(homeDir, 'notes')), homeDir, where: '~/notes' };
      },
    ],
    [
      'at the filesystem root',
      () => {
        const cwd = parse(tempDir()).root;
        return { cwd, homeDir: '/nowhere', where: cwd };
      },
    ],
  ])('does not scan %s', async (_, place) => {
    const { cwd, homeDir, where } = place();
    const result = await forkmap([], { cwd, homeDir });
    expect(result.code).toBe(0);
    expect(result.toon()).toMatchObject({
      graphs: `0 forkmap graphs listed: ${where} is not inside a git repository`,
      help: [
        'Run `forkmap` from inside a git repository to list its graphs',
        'Run `forkmap validate <path>` to check a graph file with another name',
        'Run `forkmap open <path>` to explore a graph file in the browser viewer',
      ],
    });
  });

  it('says definitively when there are no graphs', async () => {
    const dir = repository();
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
