# forkmap

**Compare implementation paths, see their tradeoffs, and choose what to build.**

Forkmap is a local web app and CLI for exploring a feature before committing to an approach.
Open a graph, follow its decisions, and try different combinations. Each path brings its own
tradeoffs, evidence, and constraints into view.

<p align="center">
  <img src="docs/assets/showcase.gif" width="1000" alt="Forkmap opens the bundled keyless-entry graph, follows its decision path, and expands the path summary to show the selected choices, tradeoffs, and warnings.">
</p>
<p align="center"><sub>The real local viewer with the bundled S32K344 example. Scores, estimates, and budget checks are example data, not measured implementation outcomes.</sub></p>

## Highlights

- **See the forks in the road.** Break a feature into the decisions that matter, with the
  alternatives for each arranged in a graph.
- **Try a different path.** Pick an option and the remaining choices re-solve around it,
  respecting dependencies and conditional decisions. Compare two paths side by side.
- **Read the reasons.** Inspect authored tradeoffs, evidence, failure modes, and operational
  concerns beside the graph. Fidelity labels distinguish a sketch from something built.
- **Keep priorities and limits separate.** Weighted scores rank the alternatives; hard budgets
  remove known violations and keep unknown measurements visible.
- **Finish with a digest.** The path summary collects selected choices, gains, costs, concerns,
  and warnings, including changes from the recommended path.
- **Work alongside an agent.** The CLI validates JSON graphs and the viewer reloads when the file
  changes. No model account or API key is needed to explore the examples.

## At a glance

| You see                  | It means                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Decision**             | A question that shapes the implementation, such as which radio or storage model to use.                                                                                      |
| **Option**               | One answer, with its tradeoffs, evidence, constraints, and production concerns.                                                                                              |
| **Universe**             | A complete path: one option for every decision that applies. Consistent universes satisfy the graph's constraints.                                                           |
| **Contender**            | A universe no other ranked universe matches or beats on every priority while improving at least one.                                                                         |
| **Dominance**            | Another option in the same decision matches or beats this one's scores on every priority and improves at least one. This compares scores, not compatibility with every path. |
| **L0 → L3**              | How well an option is known: sketch → grounded against the repo → spiked with measured evidence → built.                                                                     |
| **Budget**               | A hard limit on one decision's option measurement. Known violations are pruned; estimates or missing measurements stay unverified.                                           |
| **Conditional decision** | A question that only applies after selecting an option that unlocks it, connected with a dashed line.                                                                        |
| **Path summary**         | The live digest at the end of the graph: what this path chooses, gains, costs, and leaves unresolved.                                                                        |
| **`+` / approximate**    | `+` marks a lower-bound universe count. Approximate means the ranking search ran out of work budget; neither label measures engineering confidence.                          |

## Requirements

- **Node.js 24 or newer.**
- **pnpm 12.19.0**, pinned in `package.json`; enable it with `corepack enable` if Corepack is installed,
  or install that pnpm version with `npm install --global pnpm@12.19.0`.
- **Git and a browser** to clone the repository and open the local viewer.

## Quickstart

Clone the repository, build it, and open a bundled graph:

```sh
git clone https://github.com/sieveandsand/forkmap.git
cd forkmap
pnpm install
pnpm build
pnpm forkmap open examples/s32k344-keyless-entry.forkmap.json
```

The command prints a URL on `127.0.0.1` and opens it in your browser. Keep the terminal running;
press <kbd>Ctrl</kbd>+<kbd>C</kbd> there when you are done. Saving changes to the graph file reloads
the viewer automatically.

**Try this first:** follow the highlighted path, select an option to inspect its tradeoffs, then
select **Path summary** at the end of the graph. Use **Compare** to see how another universe
changes the choices and priority scores.

Two examples are included:

| Example                                                                         | What to explore                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [S32K344 · Wireless keyless entry](examples/s32k344-keyless-entry.forkmap.json) | Radio choices, relay defense, secure key logic, vehicle networking, and low-power wake. Includes source-backed component facts and explicitly unverified estimates; read the [design assumptions](examples/s32k344-keyless-entry-notes.md). |
| [Caiman · Growing boards](examples/caiman-growing-boards.forkmap.json)          | Four settled design decisions for growing hardware boards, with the alternatives that lost and why.                                                                                                                                         |

To browse the examples without attaching a graph file, run `pnpm dev` and open the local URL it
prints. The empty state offers both examples, a file picker, and drag-and-drop for your own JSON.

### Find your way around

The feature starts on the left, followed by a column for each decision and its options. Conditional
decisions sit immediately after the choice that unlocks them. The minimap helps you cross a large
graph; <kbd>F</kbd> returns to a readable view and <kbd>Shift</kbd>+<kbd>F</kbd> fits the whole graph.

Option details group tradeoffs under six collapsible categories, with score previews and evidence
beneath each claim. Decision details show an options-by-priority matrix. Local evidence opens
beside the graph; web documents open in a new tab. Press <kbd>Esc</kbd> to close evidence before
closing the detail panel.

| Shortcut                                     | Action                                                                                         |
| -------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| <kbd>⌘K</kbd> / <kbd>Ctrl</kbd>+<kbd>K</kbd> | Search decisions and options.                                                                  |
| Arrow keys / <kbd>Enter</kbd>                | Move between nodes / pick an option.                                                           |
| <kbd>C</kbd>                                 | Compare universes.                                                                             |
| <kbd>L</kbd>                                 | Show all `requires` and `excludes` links; hovering or selecting an option shows its own links. |
| <kbd>T</kbd>                                 | Switch between dark and light themes.                                                          |
| <kbd>?</kbd>                                 | Open the full shortcut list.                                                                   |

### Read the path summary

<p align="center">
  <img src="docs/assets/path-summary.png" width="384" alt="Expanded path summary after choosing BLE / UWB digital key: changes from recommended, gains, costs, unverified budget checks, and production concerns.">
</p>
<p align="center"><sub>A still you can inspect at your own pace. The bundled example's authored judgments and estimates are illustrative, not measured outcomes or proof of budget compliance.</sub></p>

The digest updates as you change choices. Expand it for gains, costs, concerns, unverified budget
checks, changes from recommended, and exceptions that may require another choice. Its text comes
from the graph's authored content; the viewer does not generate new reasoning.

## How ranking and constraints work

Forkmap currently provides the graph model, CLI, and viewer. You or an agent author the graph's
JSON. Model-driven graph generation, an MCP server, automated spikes, and decision records remain
future work.

### Scores express priorities

Each option has authored scores from **−2 to +2** on the project's priority axes; an omitted score
is neutral (`0`). For a universe, Forkmap sums the selected active options' scores on each axis,
then takes a weighted mean of those axis totals using the graph's priority weights. Higher scores
rank first; authored `chosen` and `recommended` statuses break score ties.

The initial **recommended path** is solved separately: it prefers authored `chosen` options,
then `recommended`, then candidates, then dominated options, with weighted scores ordering options
within each status. It is not necessarily the highest-scoring universe. Your picks constrain the
solver as it fills the remaining active decisions. Conflicting picks or an exhausted solver
budget can leave a path marked **inconsistent**.

Dominance compares priority scores: at least as good on every axis and strictly better on one.
An option can be dominated within its decision; a universe is a **contender** when no other ranked
universe dominates it. Dominated options remain available, since dependencies can still make them
relevant. Pruned options cannot be selected.

Enumeration stops at 20,000 universes or its work budget. If it stops early, the total is a lower
bound shown with `+`, and a separate search finds up to 300 best universes. Contenders are then
counted among those results. The ranking remains exact unless that search also exhausts its
budget, at which point it is labelled **approximate**.

### Constraints keep paths coherent

- **`requires`:** selecting the source option requires at least one of its listed target options.
- **`excludes`:** selecting the source option rules out each listed target option.
- **`appliesWhen`:** a conditional decision is active only when one of its unlocking options is
  selected and its parent decision is active. Inactive decisions contribute no choice or score.
- **Hard budgets:** known violations prune options before enumeration, solving, dominance, and
  ranking. Unknowns remain eligible with warnings.

Budgets check **one option in one decision**, not accumulated system totals. Two decisions can
individually fit a 1 MiB limit without proving their combined application fits in 1 MiB. Scores
summarize judgments; they do not add memory, time, energy, or other incomparable quantities.
A consistent path can still contain unverified measurements.

## Privacy and local files

The built CLI serves the viewer on loopback (`127.0.0.1`). Graph loading, layout, and ranking run
locally; exploring a graph does not call a model service. Opening external evidence links makes
normal browser requests to those destinations.

With `forkmap open`, repository evidence can read files inside the graph's configured
`repo.path` (relative to the graph file, defaulting to its directory). Paths cannot escape that
repository. Browser-opened files and built-in examples have no local repository-file access.
The viewer stores your theme preference in browser local storage; selecting options does not
write changes back to the graph file.

## Troubleshooting

| Symptom                                        | What to do                                                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm` is missing                              | Enable Corepack if available, or install the pinned pnpm version listed in [Requirements](#requirements).                                                 |
| Viewer assets or the built CLI cannot be found | Run `pnpm install` and `pnpm build` from the repository root.                                                                                             |
| The browser did not open                       | Open the URL printed by `pnpm forkmap open <graph.json> --no-open`.                                                                                       |
| An explicitly selected port is in use          | Choose another with `--port 4871`, or omit `--port` to allow automatic fallback.                                                                          |
| A graph cannot be shown                        | Run `pnpm forkmap validate <graph.json> --full`; fix the reported item paths and save. Graphs must use `forkmap.graph/v3`.                                |
| A path is inconsistent                         | Inspect constraints and summary exceptions, then change conflicting picks. A solver work limit can also prevent finding a consistent path.                |
| A budget is unverified                         | Supply a measurement valid for that budget's conditions, with supported units and the required evidence. An estimate below the limit is still unverified. |
| Local repository evidence is unavailable       | Open through the CLI and check `graph.repo.path` and the evidence's repository-relative path. Browser-opened graphs cannot read repository files.         |

## Agent integration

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

## Development

### Repository layout

| Package           | What it is                                                                             |
| ----------------- | -------------------------------------------------------------------------------------- |
| `packages/core`   | Graph types, runtime validation (zod), universe enumeration, ranking and comparison.   |
| `packages/cli`    | The agent-facing `forkmap` command and the local server. Commands register together.   |
| `packages/viewer` | The React web app: React Flow with ELK layout, running layout and ranking in a worker. |

### Workspace checks

```sh
pnpm dev          # viewer dev server (set FORKMAP_API=http://127.0.0.1:4870 to use a running `forkmap open`)
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

CI runs install, typecheck, lint, tests and the build on every pull request.

## License

[MIT](LICENSE) © 2026 Feifan Qiao.
