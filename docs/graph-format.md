# Graph format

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
Scores run from -2 to +2 per priority axis. Budgets and measurements are described in
[How ranking and constraints work](ranking-and-constraints.md#per-decision-hard-budgets).

## Clickable evidence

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
