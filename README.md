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

This repository includes the graph model, a CLI that opens a graph in a local viewer, the viewer,
and a [reusable option-generation prompt](prompts/generate-options.md). An assistant authors the
options; Forkmap validates, combines and ranks them. Automated model integration, an MCP server,
spike execution and decision-record workflows remain future work.

## Quickstart

Requires Node 24 or newer and pnpm (via `corepack enable`).

```sh
pnpm install
pnpm build
node packages/cli/dist/bin.js open examples/s32k344-keyless-entry.forkmap.json
```

`forkmap open` starts a server on `127.0.0.1`, opens the viewer in your browser, and reloads it
whenever the graph file changes, so an agent can edit the JSON while you watch.

```sh
pnpm forkmap open <graph.json> [--port 4870] [--no-open] [--no-watch]
pnpm forkmap validate <graph.json> [--json]
```

Example graphs ship in [`examples/`](examples):

- `caiman-growing-boards.forkmap.json`: four settled design decisions for growing hardware boards
  in Caiman, with the alternatives that lost and why.
- `s32k344-keyless-entry.forkmap.json`: wireless keyless entry on an NXP S32K344 zonal controller;
  radio choices, relay defense, secure key logic, vehicle networking and low-power wake, with
  source-backed component facts and explicitly unverified estimates. See the
  [design assumptions](examples/s32k344-keyless-entry-notes.md).
- `option-generation-prompt.forkmap.json`: the reusable prompt's design decisions, alternatives,
  and worker recommendations. See the [exercise notes](examples/option-generation-prompt-notes.md).

## Generate an option graph

1. Copy all of [`prompts/generate-options.md`](prompts/generate-options.md) into your assistant.
2. Append its input block, filled with the feature request, repository evidence/access, priorities
   and their categories, constraints, existing decisions, and uncertainty. Repository agents can
   inspect permitted files; in plain chat, paste relevant excerpts and state what is unavailable.
3. Save the returned JSON as `feature.forkmap.json`, then validate and open it:

```sh
pnpm forkmap validate feature.forkmap.json --json
pnpm forkmap open feature.forkmap.json
```

The prompt asks for material decisions first, distinct alternatives, honest evidence, and a
missing-alternatives critique. Without repository access it produces provisional proposals when
enough context exists, or asks for clarification when there is no meaningful fork. Recommendations
are author judgments. Validation checks the graph contract; it does not prove option quality,
coverage, factual accuracy, or engineering compliance. Enumeration combines the authored options
and cannot discover approaches the author missed.

To explore the prompt's own design in the existing viewer:

```sh
pnpm forkmap open examples/option-generation-prompt.forkmap.json --port 4873
```

Use another free port if 4873 is occupied; preserve any existing preview server.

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

Graphs are JSON documents with `"schema": "forkmap.graph/v3"`. They are validated on load, and
errors point at the exact item, for example
`decisions["d2"].options["allow-empty"].statusReason: is required when status is "pruned"`.

```jsonc
{
  "schema": "forkmap.graph/v3",
  "id": "realtime-sync",
  "title": "Real-time sync",
  "feature": { "request": "Edits appear for every collaborator within 300 ms." },
  "priorities": [
    {
      "axis": "correctness",
      "category": "correctness-safety",
      "label": "Edit correctness",
      "weight": 5,
    },
  ],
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
          "fidelity": "L0",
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

## Priority categories

The six universal categories are **correctness and safety**, **performance**,
**resource footprint**, **operability**, **delivery effort**, and **risk**. The core exports
`CORE_CATEGORIES` and `axisCatalog()`; the catalog supplies these labels and mappings without
weights or automatic priorities. A universal category used directly as an axis maps to itself.

Project-specific priorities keep their own names and explicitly map to one of the six categories,
regardless of project domain. For example, both a request latency and a wake-to-unlock priority
map to performance; buffer memory and energy demand map to resource footprint. These labels are
project axes, not replacement categories:

```json
{ "axis": "wake-to-unlock", "label": "Wake to unlock", "category": "performance", "weight": 4 }
```

Every priority declares its category. All shipped examples use v3; older documents must be
migrated by updating the schema, removing pack selection, and mapping each priority explicitly.
There is no legacy reader: the current example-data stage deliberately requires migration rather
than backward compatibility. Revisit that policy before a real deployment. Names are never guessed
into categories.

Category mappings organize meaning; they do not add another scoring term or change weights.
The viewer labels rows with project priorities only. The feature overview lists each used
universal category once, in the fixed order above, with its priorities and weights beneath it (a
category's only priority, named after the category, shows just its weight); the current-universe
summary, priority list, option tradeoffs, and comparison rows show the category as a tooltip.
Scores summarize authored -2 to +2 tradeoff judgments per axis; they do not sum memory, time,
energy, or other incomparable quantities. There is no category-level aggregate score.
Quantitative hard limits are checked separately.

## Per-decision hard budgets

Weights rank eligible options; hard budgets remove known violations before enumeration, solving,
dominance and ranking. A budget names **one decision** and a metric on its options. These are
per-option checks, **not accumulated system totals**: two decisions can each satisfy a 1 MiB
limit without proving that their combined application fits in 1 MiB. Categories do not imply units.
Memory allocations, elapsed time, and other supported quantities
use the same mechanism in any project; a budget never needs a domain selector. The `axis` must
name a selected priority, for example `buffer-memory` mapped to `resource-footprint`.
Use a metric ID for one precisely scoped quantity and record its conditions and source in the
budget description and measurement evidence. Use different metric IDs for different conditions.

```json
{
  "budgets": [
    {
      "id": "buffer-cap",
      "label": "Event-buffer allocation",
      "axis": "buffer-memory",
      "decision": "event-storage",
      "metric": "event-buffer",
      "operator": "<=",
      "value": 384,
      "unit": "KiB",
      "description": "Diagnostic buffer only; other RAM users require separate analysis."
    }
  ]
}
```

The corresponding option supplies a quantity with its basis and evidence:

```json
{
  "measurements": [
    {
      "metric": "event-buffer",
      "value": 640,
      "unit": "KiB",
      "basis": "documented",
      "evidence": [
        {
          "kind": "repo",
          "ref": "examples/s32k344-keyless-entry-notes.md#event-buffer-reservations"
        }
      ]
    }
  ]
}
```

Comparisons are inclusive: `<=` is an upper bound and `>=` a lower bound; equality passes. Values
use finite numbers. The [budget unit definitions](packages/core/src/budgets.ts) own the supported
units, dimensions and conversion scales; `BUDGET_UNITS` exposes the accepted names. Compatible
units convert explicitly: for example, decimal `kB` is 1,000 bytes and binary `KiB` is 1,024 bytes.
Unit names are case-sensitive. There is no unit inference or implicit exchange-rate conversion.

A `measured` value needs spike or benchmark evidence; a `documented` value needs document or repo
evidence. Authors must supply a value valid for the budget's stated conditions; a component typical
current is not a measured system maximum. `estimate` values, missing values, and incompatible or
unsupported measurement units remain **unverified**, even when the estimate is below the limit.
They stay eligible and produce explicit warnings, never a compliance claim. Unsupported units on
the budget itself are validation errors. Duplicate metrics on an option are rejected.

The indexed graph derives `pruned` status and reasons without overwriting the authored graph.
The CLI reports reasons and unknowns in text and `validate --json` warnings. The viewer shows them
in option details, blocks selection of pruned options, and identifies unverified checks in the
current universe. Universe checks include only active decisions; validation reports budget warnings
for all options, including inactive branches. A consistent universe can
still contain unknown measurements; exact/approximate ranking describes search accuracy, not
engineering confidence or certification.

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
