import { resolve } from 'node:path';
import { AxiError } from 'axi-sdk-js';
import { usageError } from '../args.js';
import type { CommandSpec } from '../command.js';
import { style } from '../io.js';
import { DEFAULT_PORT, startServer, type RunningServer } from '../server/server.js';
import { resolveViewerDir } from '../server/viewer-assets.js';
import { analyzeGraph, describeIssues, errorsOf, statsFields } from '../summary.js';
import { blocks, displayPath, helpBlock, shellArg, toon } from '../toon.js';

function parsePort(value: string): number {
  const port = Number(value);
  if (!/^\d+$/.test(value) || !Number.isInteger(port) || port > 65535) {
    throw usageError(`--port expects a port number between 0 and 65535, got ${value}`, openCommand);
  }
  return port;
}

/** Start the server, translating port failures into errors that say what to run instead. */
async function startViewer(
  options: Parameters<typeof startServer>[0],
  arg: string,
): Promise<RunningServer> {
  try {
    return await startServer(options);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === 'EADDRINUSE') {
      throw new AxiError(`Port ${options.port} is already in use`, 'PORT_IN_USE', [
        `Run \`forkmap open ${arg} --port 0\` to listen on any free port`,
        `Omit --port to try ${DEFAULT_PORT} and fall back to a free port`,
      ]);
    }
    if (code === 'EACCES') {
      throw new AxiError(`Not allowed to listen on port ${options.port}`, 'PORT_DENIED', [
        `Run \`forkmap open ${arg}\` to use port ${DEFAULT_PORT} or a free one`,
      ]);
    }
    throw error;
  }
}

export const openCommand: CommandSpec = {
  name: 'open',
  usage: 'forkmap open <graph> [--port <port>] [--no-open] [--no-watch]',
  summary: 'Serve a graph in the browser viewer on 127.0.0.1, reloading it when the file changes',
  args: [{ name: 'graph', description: 'path to a forkmap graph JSON file' }],
  flags: [
    {
      name: 'port',
      short: 'p',
      value: '<port>',
      description: `port to listen on (default ${DEFAULT_PORT}, or a free one if it is taken)`,
    },
    { name: 'no-open', description: 'do not open a browser (default: open one)' },
    {
      name: 'no-watch',
      description: 'do not reload the viewer when the file changes (default: watch)',
    },
  ],
  examples: [
    'forkmap open examples/s32k344-keyless-entry.forkmap.json',
    'forkmap open graph.forkmap.json --no-open',
    'forkmap open graph.forkmap.json --port 0 --no-watch',
  ],
  run: async ({ positionals, flags }, { io, cwd, homeDir }) => {
    const [graphPath = ''] = positionals;
    const portValue = flags.get('port');
    const port = typeof portValue === 'string' ? parsePort(portValue) : undefined;
    const watch = !flags.has('no-watch');
    const absolute = resolve(cwd, graphPath);
    const file = displayPath(absolute, cwd, homeDir);
    const arg = shellArg(file);

    const viewer = resolveViewerDir();
    const server = await startViewer(
      {
        graphPath: absolute,
        viewerDir: viewer.dir,
        ...(port !== undefined ? { port } : {}),
        watch,
        // Reloads are a live log for the person watching the terminal; agents check the file
        // with `forkmap validate` instead of parsing a stream.
        onReload: (payload) => {
          const time = new Date().toLocaleTimeString('en-US', { hour12: false });
          const state = payload.status === 'ok' ? '' : ` ${style.red('(invalid)')}`;
          io.err(`${style.dim(time)} reloaded ${payload.source.name}${state}`);
          const issues = describeIssues(payload);
          if (issues) io.err(issues);
        },
      },
      arg,
    );

    let browser = 'not opened (--no-open)';
    if (!flags.has('no-open')) {
      try {
        const { default: openBrowser } = await import('open');
        await openBrowser(server.url);
        browser = 'opened';
      } catch (error) {
        browser = `failed: ${error instanceof Error ? error.message : String(error)}`;
      }
    }

    const payload = server.payload();
    const help: string[] = [];
    if (!viewer.found) {
      help.push('Run `pnpm build` in the forkmap checkout to build the viewer, then reopen');
    }
    if (payload.status === 'invalid') {
      help.push(
        `Run \`forkmap validate ${arg}\` to list the errors; the viewer shows them until the file is fixed`,
      );
    } else if (watch) {
      help.push(`Run \`forkmap validate ${arg}\` after editing; the viewer reloads on save`);
    }
    help.push('The server runs until this process is interrupted (Ctrl+C) or terminated');
    io.out(
      blocks(
        toon({
          viewer: {
            url: server.url,
            graph: file,
            title: payload.status === 'ok' ? payload.graph.title : null,
            status: payload.status === 'ok' ? 'valid' : 'invalid',
            errors: errorsOf(payload).length,
            warnings: payload.warnings.length,
            ...(payload.status === 'ok' ? statsFields(analyzeGraph(payload.graph).stats) : {}),
            browser,
            watch: watch ? 'on' : 'off',
            ...(viewer.found
              ? {}
              : { assets: `missing in ${displayPath(viewer.dir, cwd, homeDir)}` }),
          },
        }),
        helpBlock(help),
      ),
    );

    await new Promise<void>((resolveStop) => {
      const stop = () => {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
        void server.close().then(resolveStop);
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    });
    return 0;
  },
};
