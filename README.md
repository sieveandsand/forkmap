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

This repository is the foundation: the graph model, an agent-ergonomic CLI that lists, validates
and opens graphs, and the viewer itself. Generating graphs with a model, the MCP server,
spikes and decision records come next and build on the same pieces.

## Quickstart

Requires Node 24 or newer and pnpm (via `corepack enable`).

```sh
pnpm install
pnpm build
node packages/cli/dist/bin/forkmap.js open examples/s32k344-keyless-entry.forkmap.json
```

`forkmap open` starts a server on `127.0.0.1`, opens the viewer in your browser, and reloads it
whenever the graph file changes, so an agent can edit the JSON while you watch.

```sh
pnpm forkmap                     # list the *.forkmap.json graphs in this repository
pnpm forkmap validate <graph.json> [--json] [--full]
pnpm forkmap open <graph.json> [--port 4870] [--no-open] [--no-watch]
pnpm forkmap setup hooks
```

`pnpm forkmap` runs from the repository root. To use forkmap in another directory, run
`node <checkout>/packages/cli/dist/bin/forkmap.js` there, or put that file on your `PATH` as
`forkmap`. See [Agent interface](#agent-interface) for what each command prints.

Two example graphs ship in [`examples/`](examples):

- `caiman-growing-boards.forkmap.json`: four settled design decisions for growing hardware boards
  in Caiman, with the alternatives that lost and why.
- `s32k344-keyless-entry.forkmap.json`: wireless keyless entry on an NXP S32K344 zonal controller;
  radio choices, relay defense, secure key logic, vehicle networking and low-power wake, with
  source-backed component facts and explicitly unverified estimates. See the
  [design assumptions](examples/s32k344-keyless-entry-notes.md).

## The viewer

- Left to right: the feature, then one column per decision with its options. Conditional decisions
  appear right after the option that unlocks them.
- The recommended universe is highlighted. Click options to build your own; the rest of the
  universe re-solves around your picks. Conflicting picks or an exhausted solver budget can leave
  a result marked inconsistent.
- The detail panel groups an option's tradeoffs into collapsible universal-category outlines,
  with score previews on category rows and evidence beneath each claim. It also shows production
  concerns (failure modes, operations, security, migration), constraints and fidelity. Decisions
  show an options-by-priority matrix.
- Clickable local evidence opens beside the graph without closing the option detail. Reasoning
  expands into its structured argument, local documents show their authored content, and
  repository evidence shows a local file or links to its exact remote location. Web documents open
  in a new browser tab. Press <kbd>Esc</kbd> to close evidence before closing the detail panel.
- Compare any two universes side by side: which decisions differ and how each priority moves.
- The flow ends in a live path summary of the selected choices, authored tradeoffs and warnings.
  Select it to expand the digest's gains, costs, concerns, and unverified budget checks, alongside
  changes from recommended and exceptions that may require another choice.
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
      "category": "correctness",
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
          "fidelity": "L2",
          "status": "recommended",
          "tradeoffs": [
            {
              "axis": "correctness",
              "score": 0,
              "claim": "Ordering is decided elsewhere.",
              "evidence": [
                {
                  "kind": "reasoning",
                  "ref": "Transport is order-agnostic",
                  "detail": {
                    "summary": "Ordering must come from the system around the transport.",
                    "steps": [
                      "The socket delivers each sender's messages in order.",
                      "Multiple editors still need one shared operation sequence.",
                    ],
                    "limitations": ["Per-sender ordering alone does not order concurrent edits."],
                  },
                },
              ],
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

### Clickable evidence

Reasoning and local document evidence can carry optional `detail` with a `summary`, ordered
`steps`, and optional `assumptions` and `limitations`. All four are structured authored content;
the viewer does not generate additional reasoning. Reasoning without `detail` remains plain
evidence. Local documents use their reference, note and optional detail in the side pane.

Repository evidence uses a repository-relative path in `ref`, optionally followed by `#L12` for one
line or `#L12-L18` for an inclusive range. A Markdown heading fragment such as `#storage-format` is
also supported. Descriptive suffixes such as `docs/STORAGE.md §4 pin digests` are accepted, but a
label without a usable file path is never turned into a guessed link.

When `graph.repo.url` names a GitHub or GitLab repository, the evidence pane links to that file at
`graph.repo.ref` (or `HEAD` when omitted), including the exact line range. With `forkmap open`, the
pane can also read the local file through the loopback server. `graph.repo.path` locates the local
repository relative to the graph file and defaults to the graph's directory. Paths cannot escape
that repository. Browser-opened files and built-in examples have no local-file access; a configured
remote remains available. Documents with a `url` open in a new browser tab, preserving the
original external-document behavior; the viewer does not embed remote pages. Documents without a
URL open directly in the side pane.

## Priority categories

The six universal categories, named by their IDs, are **correctness**, **performance**,
**resource**, **operability**, **effort**, and **risk**. The core exports
`CORE_CATEGORIES` and `axisCatalog()`; the catalog supplies these labels and mappings without
weights or automatic priorities. A universal category used directly as an axis maps to itself.

Project-specific priorities keep their own names and explicitly map to one of the six categories,
regardless of project domain. For example, both a request latency and a wake-to-unlock priority
map to performance; buffer memory and energy demand map to resource. These labels are
project axes, not replacement categories:

```json
{ "axis": "wake-to-unlock", "label": "Wake to unlock", "category": "performance", "weight": 4 }
```

Every priority declares its category. All shipped examples use v3; older documents must be
migrated by updating the schema, removing pack selection, and mapping each priority to one of the
six category IDs.
There is no legacy reader: the current example-data stage deliberately requires migration rather
than backward compatibility. Revisit that policy before a real deployment. Names are never guessed
into categories.

Category mappings organize meaning; they do not add another scoring term or change weights.
Repository/model-generated axes and slider presets are separate future work.
The viewer labels rows with project priorities. Option tradeoffs are grouped under collapsible
universal-category headings in the fixed order above; the first used category starts open, and
small score dots preview each priority on category rows. The feature overview lists each used
category once with its priorities and weights beneath it (a category's only priority, named after
the category, shows just its weight); the current-universe summary, priority list, and comparison
rows show the category as a tooltip. Scores summarize authored -2 to +2 tradeoff judgments per
axis; they do not sum memory, time,
energy, or other incomparable quantities. There is no category-level aggregate score.
Quantitative hard limits are checked separately.

## Per-decision hard budgets

Weights rank eligible options; hard budgets remove known violations before enumeration, solving,
dominance and ranking. A budget names **one decision** and a metric on its options. These are
per-option checks, **not accumulated system totals**: two decisions can each satisfy a 1 MiB
limit without proving that their combined application fits in 1 MiB. Categories do not imply units.
Memory allocations, elapsed time, and other supported quantities
use the same mechanism in any project; a budget never needs a domain selector. The `axis` must
name a selected priority, for example `buffer-memory` mapped to `resource`.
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
The CLI reports reasons and unknowns as `validate` warnings, in TOON or with `--json`. The viewer
shows them in option details, blocks selection of pruned options, and identifies unverified checks
in the current universe. Universe checks include only active decisions; validation reports budget
warnings for all options, including inactive branches. A consistent universe can
still contain unknown measurements; exact/approximate ranking describes search accuracy, not
engineering confidence or certification.

## Agent interface

The `forkmap` CLI follows the [AXI](https://github.com/kunchenguid/axi) principles for
agent-ergonomic command lines, so an agent can work with graphs without reading whole JSON files
or guessing at flags.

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
- **Output.** Everything an agent reads goes to stdout as [TOON](https://toonformat.dev/), errors
  included, and most outputs end with `help` lines naming the next useful command. Counts that
  stopped at a limit are marked: `20000+` universes, or contenders `among the top 300`.
- **Errors and exit codes.** `0` success, `1` the graph is invalid or the command failed, `2` a
  usage error. Unknown commands, unknown flags, missing values and wrong argument counts are
  rejected by name, with the command's valid flags and usage in the same response. Nothing
  prompts.
- **Help.** `forkmap --help` lists the commands; `forkmap <command> --help` (or `-h`) gives one
  command's arguments, flags with defaults, and examples. `-v`, `-V` and `--version` print the
  bare version without loading the rest of the CLI.

### Ambient context: session hook or skill

Agents can see forkmap's home view without being told to run it. Use whichever of these fits;
you only need one.

- **Session hook (recommended).** `forkmap setup hooks` installs a session-start hook for Claude
  Code (`~/.claude/settings.json`), Codex (`~/.codex/hooks.json`, enabling hooks in
  `~/.codex/config.toml`) and OpenCode (`~/.config/opencode/plugins/`), so every session starts
  with the graphs in the git repository it starts in. Run it from the built CLI; rerunning it is a
  no-op, or repairs the hook's path if the checkout has moved. If the CLI's path contains spaces
  or other characters a shell would split, put it on your `PATH` as `forkmap` first, so the hook
  runs the bare name.
- **Skill.** [`skills/forkmap/SKILL.md`](skills/forkmap/SKILL.md) loads on demand in any agent
  that supports [Agent Skills](https://agentskills.io), for example with
  `npx skills add sieveandsand/forkmap --skill forkmap`. It holds no live state and is generated
  from the CLI's own help: after changing commands, run `pnpm build` and
  `pnpm --filter forkmap skill`. A test fails while the committed skill is stale.

## Repository layout

| Package           | What it is                                                                             |
| ----------------- | -------------------------------------------------------------------------------------- |
| `packages/core`   | Graph types, runtime validation (zod), universe enumeration, ranking and comparison.   |
| `packages/cli`    | The agent-facing `forkmap` command and the local server. Commands register together.   |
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
