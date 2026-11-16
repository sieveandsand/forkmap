import { relative } from 'node:path';
import { InvalidArgumentError } from 'commander';
import type { CommandRegistrar } from '../program.js';
import { style } from '../io.js';
import { DEFAULT_PORT, startServer } from '../server/server.js';
import { resolveViewerDir } from '../server/viewer-assets.js';
import { describeIssues, describeStats, graphStats } from '../summary.js';

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new InvalidArgumentError('expected a port number between 0 and 65535');
  }
  return port;
}

interface OpenOptions {
  port?: number;
  open: boolean;
  watch: boolean;
}

export const registerOpen: CommandRegistrar = (program, { io }) => {
  program
    .command('open')
    .description('Open a graph in the viewer, served locally on 127.0.0.1')
    .argument('<graph>', 'path to a forkmap graph JSON file')
    .option(
      '-p, --port <port>',
      `port to listen on (default ${DEFAULT_PORT}, or a free one)`,
      parsePort,
    )
    .option('--no-open', 'do not open a browser')
    .option('--no-watch', 'do not reload the viewer when the file changes')
    .action(async (graphPath: string, options: OpenOptions) => {
      const viewer = resolveViewerDir();
      if (!viewer.found) {
        io.err(
          style.yellow(`Viewer assets not found at ${viewer.dir}. Build them with \`pnpm build\`.`),
        );
      }
      const server = await startServer({
        graphPath,
        viewerDir: viewer.dir,
        ...(options.port !== undefined ? { port: options.port } : {}),
        watch: options.watch,
        onReload: (payload) => {
          const time = new Date().toLocaleTimeString('en-US', { hour12: false });
          if (payload.status === 'ok') {
            io.out(`${style.dim(time)} reloaded ${payload.source.name}`);
          } else {
            io.out(`${style.dim(time)} reloaded ${payload.source.name} ${style.red('(invalid)')}`);
          }
          const issues = describeIssues(payload);
          if (issues) io.out(issues);
        },
      });

      const payload = server.payload();
      const title = payload.status === 'ok' ? payload.graph.title : payload.source.name;
      const absolute = payload.source.path ?? graphPath;
      const fromCwd = relative(process.cwd(), absolute);
      const shownPath = fromCwd && !fromCwd.startsWith('..') ? fromCwd : absolute;
      io.out('');
      io.out(`  ${style.bold('forkmap')}  ${title}`);
      io.out(
        `  ${style.dim('graph ')}  ${shownPath}${payload.status === 'ok' ? `  ${style.dim(describeStats(graphStats(payload)))}` : ''}`,
      );
      io.out(`  ${style.dim('viewer')}  ${style.cyan(server.url)}`);
      io.out(
        `  ${style.dim(options.watch ? 'Watching for changes. Press Ctrl+C to stop.' : 'Press Ctrl+C to stop.')}`,
      );
      io.out('');
      const issues = describeIssues(payload);
      if (issues) {
        io.out(issues);
        if (payload.status === 'invalid') {
          io.out(style.dim('The viewer shows these errors and reloads when the file is fixed.'));
        }
      }

      if (options.open) {
        try {
          const { default: openBrowser } = await import('open');
          await openBrowser(server.url);
        } catch (error) {
          io.err(
            `Could not open a browser: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      await new Promise<void>((resolve) => {
        const stop = () => {
          process.off('SIGINT', stop);
          process.off('SIGTERM', stop);
          void server.close().then(resolve);
        };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
      });
    });
};
