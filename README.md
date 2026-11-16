# forkmap

Explore a feature's implementation approaches as a graph of parallel universes, with grounded
tradeoffs.

Most features can be built several production-grade ways. forkmap maps them instead of making you
prompt for pros and cons one approach at a time:

- **Decisions, not whole solutions.** A feature breaks into a few high-impact or hard-to-reverse
  decision points (storage, sync model, API shape…), each with distinct options. Low-impact choices
  collapse to sensible defaults.
- **Universes.** One coherent path through the decisions is a _universe_. Constraints between
  options (`requires`, `excludes`) and decisions that only apply after a particular option keep
  every universe consistent.
- **Ranked by your priorities.** Tradeoffs are scored per priority axis and weighted by what the
  project cares about. Options another option beats on every axis are marked dominated, and the
  universes nobody beats on every axis are the real contenders. If counting reaches its
  20,000-universe limit or work budget, the total is shown as a lower bound with `+`, and forkmap
  searches for up to 300 best universes and counts contenders among them. That ranking is exact
  unless this separate search exhausts its budget, in which case it is labelled approximate.
- **Fidelity rises where you look.** Every option records how well it is known: L0 sketch, L1
  grounded against the repo, L2 spiked with measured evidence, L3 built.

This repository is the foundation: the graph model, a CLI that opens a graph in a local viewer,
and the viewer itself. Generating graphs with a model, the MCP server, spikes and decision records
come next and build on the same pieces.

## Quickstart

Requires Node 24 or newer and pnpm (via `corepack enable`).

```sh
pnpm install
pnpm build
node packages/cli/dist/bin.js open examples/realtime-sync.forkmap.json
```

`forkmap open` starts a server on `127.0.0.1`, opens the viewer in your browser, and reloads it
whenever the graph file changes, so an agent can edit the JSON while you watch.

```sh
pnpm forkmap open <graph.json> [--port 4870] [--no-open] [--no-watch]
pnpm forkmap validate <graph.json> [--json]
```

Two example graphs ship in [`examples/`](examples):

- `caiman-growing-boards.forkmap.json`: four settled design decisions for growing hardware boards
  in Caiman, with the alternatives that lost and why.
- `realtime-sync.forkmap.json`: adding real-time collaboration to a web app; transport, conflict
  model, persistence and fan-out, with conditional decisions and constraints (2,500 universes).

## The viewer

- Left to right: the feature, then one column per decision with its options. Conditional decisions
  appear right after the option that unlocks them.
- The recommended universe is highlighted. Click options to build your own; the rest of the
  universe re-solves around your picks. Conflicting picks or an exhausted solver budget can leave
  a result marked inconsistent.
- The detail panel shows an option's tradeoffs with evidence, production concerns (failure modes,
  operations, security, migration), constraints and fidelity. Decisions show an options-by-priority
  matrix.
- Compare any two universes side by side: which decisions differ and how each priority moves.
- Dependencies stay visible: each option's edge runs to the decision that follows it, options
  that unlock a conditional decision connect with a dashed line, and hovering or selecting an
  option draws its `requires` and `excludes` links (<kbd>L</kbd> shows them all).
- Opens at a readable zoom; the minimap and <kbd>Shift</kbd>+<kbd>F</kbd> show the whole graph.
- Keyboard first: <kbd>⌘K</kbd> search, arrow keys between nodes, <kbd>Enter</kbd> to pick,
  <kbd>C</kbd> compare, <kbd>F</kbd> readable view, <kbd>T</kbd> theme, <kbd>?</kbd> for the full
  list.
- Dark and light themes.

Without a server the viewer shows an empty state where you can open a file or try an example.

## Graph format

Graphs are JSON documents with `"schema": "forkmap.graph/v1"`. They are validated on load, and
errors point at the exact item, for example
`decisions["d2"].options["allow-empty"].statusReason: is required when status is "pruned"`.

```jsonc
{
  "schema": "forkmap.graph/v1",
  "id": "realtime-sync",
  "title": "Real-time sync",
  "feature": { "request": "Edits appear for every collaborator within 300 ms." },
  "priorities": [{ "axis": "correctness", "label": "Edit correctness", "weight": 5 }],
  "decisions": [
    {
      "id": "d-transport",
      "title": "Transport",
      "question": "How do updates travel between the server and browsers?",
      "whyItMatters": "It sets the latency floor and what fan-out has to do.",
      "impact": "high",
      "reversibility": "moderate",
      "options": [
        {
          "id": "o-ws",
          "title": "WebSockets",
          "summary": "A persistent socket per tab carries ops both ways.",
          "fidelity": "L2",
          "status": "recommended",
          "tradeoffs": [
            {
              "axis": "correctness",
              "score": 0,
              "claim": "Ordering is decided elsewhere.",
              "evidence": [{ "kind": "reasoning", "ref": "Transport is order-agnostic" }],
            },
          ],
          "concerns": { "failureModes": ["Reconnect storms after a deploy."] },
        },
        // … at least two options per decision
      ],
    },
    // Conditional decisions add "appliesWhen": ["o-ws"]
  ],
  "constraints": [{ "kind": "requires", "from": "o-a", "to": ["o-b"], "reason": "Why A needs B." }],
}
```

Option status is one of `candidate`, `recommended`, `chosen`, `dominated` or `pruned` (the last two
need a `statusReason`). Evidence kinds are `reasoning`, `repo`, `spike`, `benchmark` and `document`.
Scores run from -2 to +2 per priority axis.

## Repository layout

| Package           | What it is                                                                             |
| ----------------- | -------------------------------------------------------------------------------------- |
| `packages/core`   | Graph types, runtime validation (zod), universe enumeration, ranking and comparison.   |
| `packages/cli`    | The `forkmap` command and the local server. New commands register alongside `open`.    |
| `packages/viewer` | The React web app: React Flow with ELK layout, running layout and ranking in a worker. |

## Development

```sh
pnpm dev          # viewer dev server (set FORKMAP_API=http://127.0.0.1:4870 to use a running `forkmap open`)
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

CI runs install, typecheck, lint, tests and the build on every pull request.

## License

Not chosen yet.
