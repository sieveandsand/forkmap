# How ranking and constraints work

Forkmap currently provides the graph model, CLI, and viewer. You or an agent author the graph's
JSON. Model-driven graph generation, an MCP server, automated spikes, and decision records remain
future work.

See the [graph format](graph-format.md) for how priorities, options, and constraints are authored.

## Scores express priorities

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

## Constraints keep paths coherent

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
use finite numbers. The [budget unit definitions](../packages/core/src/budgets.ts) own the supported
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
