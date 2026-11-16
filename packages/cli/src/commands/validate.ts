import type { CommandRegistrar } from '../program.js';
import { loadGraphFile } from '../load-graph.js';
import { style } from '../io.js';
import { describeIssues, describeStats, graphStats } from '../summary.js';

export const registerValidate: CommandRegistrar = (program, { io, setExitCode }) => {
  program
    .command('validate')
    .description('Check a graph file against the forkmap schema')
    .argument('<graph>', 'path to a forkmap graph JSON file')
    .option('--json', 'print the result as JSON')
    .action(async (graphPath: string, options: { json?: boolean }) => {
      const payload = await loadGraphFile(graphPath);
      const stats = payload.status === 'ok' ? graphStats(payload) : undefined;
      if (options.json) {
        io.out(
          JSON.stringify(
            {
              ok: payload.status === 'ok',
              file: payload.source.path,
              errors: payload.status === 'invalid' ? payload.errors : [],
              warnings: payload.warnings,
              ...(stats ? { stats } : {}),
            },
            null,
            2,
          ),
        );
      } else {
        if (payload.status === 'ok' && stats) {
          io.out(`${style.green('✓')} ${payload.source.name}  ${style.dim(describeStats(stats))}`);
        }
        const issues = describeIssues(payload);
        if (issues) (payload.status === 'ok' ? io.out : io.err)(issues);
      }
      setExitCode(payload.status === 'ok' ? 0 : 1);
    });
};
