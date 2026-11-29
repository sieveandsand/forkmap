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

| You see                  | It means                                                                                                                                                                         |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Decision**             | A question that shapes the implementation, such as which radio or storage model to use.                                                                                          |
| **Option**               | One answer, with its tradeoffs, evidence, constraints, and production concerns.                                                                                                  |
| **Universe**             | A complete path: one option for every decision that applies. Consistent universes satisfy the graph's constraints.                                                               |
| **Contender**            | A universe no other ranked universe matches or beats on every priority while improving at least one.                                                                             |
| **Dominance**            | Another option in the same decision matches or beats this one's scores on every priority and improves at least one. This compares scores, not compatibility with every path.     |
| **L0 → L3**              | How well an option is known: sketch → grounded against the repo → spiked with measured evidence → built.                                                                         |
| **Budget**               | A hard limit on one decision's option measurement. Known violations are pruned; estimates or missing measurements stay unverified.                                               |
| **Conditional decision** | An **Only if** question that applies after selecting an option that unlocks it. It stacks behind that decision and fans out behind it, linked by a dashed line, once it applies. |
| **Path summary**         | The live digest at the end of the graph: what this path chooses, gains, costs, and leaves unresolved.                                                                            |
| **`+` / approximate**    | `+` marks a lower-bound universe count. Approximate means the ranking search ran out of work budget; neither label measures engineering confidence.                              |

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
the viewer automatically. Everything runs locally; exploring a graph does not call a model service.

**Try this first:** follow the highlighted path, select an option to inspect its tradeoffs, then
select **Path summary** at the end of the graph. Use **Compare** (<kbd>C</kbd>) to see how another
universe changes the choices and priority scores. Press <kbd>?</kbd> for every shortcut.

<p align="center">
  <img src="docs/assets/path-summary.png" width="384" alt="Expanded path summary after choosing BLE / UWB digital key: changes from recommended, gains, costs, unverified budget checks, and production concerns.">
</p>
<p align="center"><sub>The expanded path summary for a custom path. The bundled example's authored judgments and estimates are illustrative, not measured outcomes or proof of budget compliance.</sub></p>

Two examples are included:

| Example                                                                         | What to explore                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [S32K344 · Wireless keyless entry](examples/s32k344-keyless-entry.forkmap.json) | Radio choices, relay defense, secure key logic, vehicle networking, and low-power wake. Includes source-backed component facts and explicitly unverified estimates; read the [design assumptions](examples/s32k344-keyless-entry-notes.md). |
| [Caiman · Growing boards](examples/caiman-growing-boards.forkmap.json)          | Four settled design decisions for growing hardware boards, with the alternatives that lost and why.                                                                                                                                         |

You or an agent author graphs as JSON; Forkmap does not generate them. To write your own, start
from the [graph format](docs/graph-format.md) and check it with
`pnpm forkmap validate <graph.json>`.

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

## Going deeper

- [Using the viewer](docs/using-the-viewer.md): navigation, keyboard shortcuts, evidence, and the path summary.
- [How ranking and constraints work](docs/ranking-and-constraints.md): scores, the recommended
  path, dominance, constraints, and per-decision hard budgets.
- [Graph format](docs/graph-format.md): the `forkmap.graph/v3` schema, clickable evidence, and
  priority categories.
- [Agent integration](docs/agent-integration.md): the AXI-style CLI, session hooks, and the
  Forkmap agent skill.
- [Architecture and development](docs/architecture.md): repository layout, privacy and local
  files, and workspace checks.

## License

[MIT](LICENSE) © 2026 Feifan Qiao.
