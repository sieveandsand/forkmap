import { DESCRIPTION } from './command.js';
import { HOME_HELP } from './commands/home.js';
import { COMMANDS } from './program.js';

/** Where the installable skill lives, relative to the repository root. */
export const SKILL_PATH = 'skills/forkmap/SKILL.md';

/** Trigger-shaped: what the agent is doing when it should load the skill. */
export const SKILL_DESCRIPTION =
  'Inspect, validate and open forkmap decision graphs (*.forkmap.json) with the forkmap CLI: ' +
  'list the graphs in a repository, summarize decisions and the recommended universe, check a ' +
  'graph after editing it, and serve it in the browser viewer. Use whenever a task creates, ' +
  'edits, reviews or presents a forkmap graph.';

/** A YAML single-quoted scalar, the form Prettier keeps for this repository. */
function yamlQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/**
 * The installable skill, generated from the CLI's own description, commands and home-view
 * suggestions so it cannot drift from them. It holds no live state: the session hook and the
 * CLI itself show the graphs that exist.
 */
export function skillMarkdown(): string {
  const commands = COMMANDS.map((command) => `- \`${command.usage}\`: ${command.summary}.`);
  const nextSteps = HOME_HELP.map((line) => `- ${line}.`);
  return `---
name: forkmap
description: ${yamlQuote(SKILL_DESCRIPTION)}
---

# forkmap

${DESCRIPTION}

## When to use

Use forkmap whenever a task touches a forkmap graph: finding the graphs in a repository, reading
a graph's decisions and recommended universe without loading the whole JSON, checking a graph
after you edit it, or opening it in the viewer for a person to explore.

## Commands

Run \`forkmap\` with no arguments first: it lists the graph files under the current directory.

${commands.join('\n')}

From that list:

${nextSteps.join('\n')}

Every command prints TOON on stdout, errors included, and ends with \`help\` lines that suggest
the next command. Exit codes: 0 success, 1 the graph is invalid or the command failed, 2 usage
error. Run \`forkmap <command> --help\` for a command's flags, defaults and examples; the live
CLI is the source of truth.

## Running forkmap

forkmap is not published to a package registry. If \`forkmap\` is not on PATH, build a forkmap
checkout with \`pnpm install && pnpm build\` and run
\`node <checkout>/packages/cli/dist/bin/forkmap.js <command>\` from the directory you are working
in. Replace the leading \`forkmap\` in suggested commands with that.
`;
}
