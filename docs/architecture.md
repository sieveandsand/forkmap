# Architecture and development

## Repository layout

| Package           | What it is                                                                             |
| ----------------- | -------------------------------------------------------------------------------------- |
| `packages/core`   | Graph types, runtime validation (zod), universe enumeration, ranking and comparison.   |
| `packages/cli`    | The agent-facing `forkmap` command and the local server. Commands register together.   |
| `packages/viewer` | The React web app: React Flow with ELK layout, running layout and ranking in a worker. |

The core's model is described in [Graph format](graph-format.md) and
[How ranking and constraints work](ranking-and-constraints.md); the CLI's agent-facing interface
is described in [Agent integration](agent-integration.md).

## Privacy and local files

The built CLI serves the viewer on loopback (`127.0.0.1`). Graph loading, layout, and ranking run
locally; exploring a graph does not call a model service. Opening external evidence links makes
normal browser requests to those destinations.

With `forkmap open`, repository evidence can read files inside the graph's configured
`repo.path` (relative to the graph file, defaulting to its directory). Paths cannot escape that
repository. Browser-opened files and built-in examples have no local repository-file access.
The viewer stores your theme preference in browser local storage; selecting options does not
write changes back to the graph file.

## Workspace checks

```sh
pnpm dev          # viewer dev server (set FORKMAP_API=http://127.0.0.1:4870 to use a running `forkmap open`)
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

CI runs install, typecheck, lint, tests and the build on every pull request.

The README showcase images and how to refresh them are described in
[docs/assets](assets/README.md).
