---
name: forkmap
description: 'Inspect, validate and open forkmap decision graphs (*.forkmap.json) with the forkmap CLI: list the graphs in a repository, summarize decisions and the recommended universe, check a graph after editing it, and serve it in the browser viewer. Use whenever a task creates, edits, reviews or presents a forkmap graph.'
---

# forkmap

Explore a feature's implementation approaches as a graph of parallel universes with grounded tradeoffs: list, inspect, validate and open forkmap graphs (*.forkmap.json).

## When to use

Use forkmap whenever a task touches a forkmap graph: finding the graphs in a repository, reading
a graph's decisions and recommended universe without loading the whole JSON, checking a graph
after you edit it, or opening it in the viewer for a person to explore.

## Commands

Run `forkmap` with no arguments first: it lists the graph files under the current directory.

- `forkmap show <graph> [--full] [--fields <a,b>]`: Summarize a graph: its feature, priorities, decisions and the recommended universe.
- `forkmap validate <graph> [--json] [--full]`: Check a graph against the forkmap schema and list its errors and warnings.
- `forkmap open <graph> [--port <port>] [--no-open] [--no-watch]`: Serve a graph in the browser viewer on 127.0.0.1, reloading it when the file changes.
- `forkmap setup hooks [--project]`: Install or repair session-start hooks that show forkmap's home view to Claude Code, Codex and OpenCode.

From that list:

- Run `forkmap show <file>` for a graph's decisions and recommended universe.
- Run `forkmap validate <file>` to list a graph's errors and warnings.
- Run `forkmap open <file>` to explore a graph in the browser viewer.

Every command prints TOON on stdout, errors included, and ends with `help` lines that suggest
the next command. Exit codes: 0 success, 1 the graph is invalid or the command failed, 2 usage
error. Run `forkmap <command> --help` for a command's flags, defaults and examples; the live
CLI is the source of truth.

## Running forkmap

forkmap is not published to a package registry. If `forkmap` is not on PATH, build a forkmap
checkout with `pnpm install && pnpm build` and run
`node <checkout>/packages/cli/dist/bin/forkmap.js <command>` from the directory you are working
in. Replace the leading `forkmap` in suggested commands with that.
