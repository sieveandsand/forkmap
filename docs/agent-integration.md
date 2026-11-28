# Agent integration

The `forkmap` CLI follows the [AXI](https://github.com/kunchenguid/axi) principles for
agent-ergonomic command lines, so an agent can work with graphs without reading whole JSON files
or guessing at flags.

```sh
pnpm forkmap                     # discover *.forkmap.json graphs in this repository
pnpm forkmap validate <graph.json> [--json] [--full]
pnpm forkmap open <graph.json> [--port 4870] [--no-open] [--no-watch]
pnpm forkmap setup hooks
```

`pnpm forkmap` runs from the repository root. In another project, run
`node <checkout>/packages/cli/dist/bin/forkmap.js` from that project's directory, or put the built
executable on your `PATH` as `forkmap`. An agent can edit the JSON, validate it, and let the open
viewer reload the result.

- **Content first.** `forkmap` with no arguments identifies itself (`bin`, `description`) and
  lists the `*.forkmap.json` files in the git repository that encloses the current directory, from
  any subdirectory, as `file,title,status,issues` with each file relative to the current
  directory, or says plainly that there are none. Outside a repository, or in one that spans your
  home directory or the filesystem root, it says so instead of scanning. Discovery skips hidden
  directories and `node_modules` and stops after 2,000 directories, saying so when it does. Graphs
  with other names still work when passed to a command.
- **`validate <graph>`** reports status, error and warning counts, and the graph's decision,
  option, universe and contender counts, then the issues themselves (the first 50 of each kind
  unless `--full`). `--json` prints the complete machine-readable result.
- **`open <graph>`** prints the viewer URL and the graph's status once, then keeps serving until
  interrupted; reload logs go to stderr for the person watching the terminal.
- **Output.** Everything an agent reads goes to stdout as [TOON](https://github.com/toon-format/toon), errors
  included, and most outputs end with `help` lines naming the next useful command. Counts that
  stopped at a limit are marked: `20000+` universes, or contenders `among the top 300`.
- **Errors and exit codes.** `0` success, `1` the graph is invalid or the command failed, `2` a
  usage error. Unknown commands, unknown flags, missing values and wrong argument counts are
  rejected by name, with the command's valid flags and usage in the same response. Nothing
  prompts.
- **Help.** `forkmap --help` lists the commands; `forkmap <command> --help` (or `-h`) gives one
  command's arguments, flags with defaults, and examples. `-v`, `-V` and `--version` print the
  bare version without loading the rest of the CLI.

## Ambient context: session hook or skill

Agents can see forkmap's home view without being told to run it. Use whichever of these fits;
you only need one.

- **Session hook (recommended).** `forkmap setup hooks` installs a session-start hook for Claude
  Code (`~/.claude/settings.json`), Codex (`~/.codex/hooks.json`, enabling hooks in
  `~/.codex/config.toml`) and OpenCode (`~/.config/opencode/plugins/`), so every session starts
  with the graphs in the git repository it starts in. Run it from the built CLI; rerunning it is a
  no-op, or repairs the hook's path if the checkout has moved. If the CLI's path contains spaces
  or other characters a shell would split, put it on your `PATH` as `forkmap` first, so the hook
  runs the bare name.
- **Skill.** [`skills/forkmap/SKILL.md`](../skills/forkmap/SKILL.md) loads on demand in any agent
  that supports [Agent Skills](https://agentskills.io), for example with
  `npx skills add sieveandsand/forkmap --skill forkmap`. It holds no live state and is generated
  from the CLI's own help: after changing commands, run `pnpm build` and
  `pnpm --filter forkmap skill`. A test fails while the committed skill is stale.
