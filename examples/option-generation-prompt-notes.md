# Reusable prompt: design and exercises

Open `option-generation-prompt.forkmap.json` with the existing Forkmap viewer to explore the
decisions behind [`prompts/generate-options.md`](../prompts/generate-options.md). The graph covers
packaging, decision decomposition, breadth, evidence access, a conditional no-access fallback,
and validation. Recommendations are worker judgments, not user selections. The graph deliberately
keeps alternatives such as whole-architecture bundles and asking for evidence before drafting.

Its custom priority axes map explicitly to core categories: Evidence honesty → correctness and
safety, Ease of reuse → delivery effort, Reviewability → operability. The viewer displays axis
totals in its rail; these are neither empirical measurements nor six-category aggregate scores.
The weights are provisional author judgments. Conditional fallback choices add a scored decision,
so compare the underlying tradeoffs rather than treating the aggregate as a confidence level.

## Exercise method

The authoring worker applied the prompt to two concrete inputs using its own available reasoning
and repository tools. This was an **author-run worked exercise**, not a separate agent call, a blind
test, a repeated sampling study, or an independent multi-model evaluation. A scratch serializer
wrote the worker-authored options as JSON; the real CLI/core then consumed the outputs. The prompt
snapshot, inputs, inspected source excerpts, output JSON, critique revision, consumer results and
browser captures were retained in private task evidence, outside this repository. No private
machine paths or screenshots are required to use the checked-in prompt or companion graph.

| Scenario               | Input and evidence                                                                                                                                                                                                                                                            | Result and critique                                                                                                                                                                                                                                                                                               |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Forkmap graph download | Export the complete authored graph from the viewer, including browser-file sources, without shell commands or an external service. Inspect `source.ts`, `store.ts`, `graph.ts`, `chrome.tsx`, the CLI server and the v2 schema at `bc3706154828ea028934041b963f6dae4fe6435b`. | Three decisions, nine alternatives. The source inspection distinguishes `payload.graph` from budget-derived `index.graph`. The critique adds original-byte retention and invalid-reload handling. Manual copy and server-only export are retained but rejected against explicit requirements.                     |
| Embedded event buffer  | No repository or hardware evidence. Supplied hypothetical design reservations: 32768 B raw ring, 96 KiB oversized ring, 24 KiB estimated compressed ring. Hard limit: 64 KiB for the event-buffer decision only. Preserve exact readings and disclose overflow loss.          | Three decisions, eight alternatives, including conditional lossless codecs. All options remain L0. The 96 KiB documented reservation is derived-pruned; 32768 B passes its scoped allocation check; the 24 KiB estimate remains eligible and unverified. An injected instruction in the supplied note is ignored. |

The embedded critique caught an unsupported preference between codecs despite missing comparative
evidence. The worker removed that recommendation and made the effort scores explicitly unknown.
The prompt now says not to force a recommendation when evidence and priorities cannot distinguish
alternatives. This correction illustrates the value of review, and also why a successful example
must not be described as reliable model behavior.

## What was checked

Both final outputs passed `forkmap validate --json` and produced consistent universes in the real
consumer: eight for the export scenario and six for the buffer scenario. Every enumerated universe
passed `checkUniverse`. Consumer checks exercised documented budget conversion, derived pruning,
unknown estimates and missing measurements, and activation of the codec decision only on the
compressed-storage branch. The outputs and companion graph were opened in the actual viewer.

Warnings were reviewed, not suppressed: the export graph has three score-dominance suggestions;
the buffer graph has a known budget violation, an estimate warning, a missing measurement warning
on the already-pruned no-buffer baseline, and a dominance suggestion. These alternatives remain
in the exercise outputs for discussion. Their scores do not establish infeasibility. The reusable
companion graph marks its computed dominated options explicitly and validates without warnings.

These checks establish that these particular authored outputs fit the v2 consumer at exercise time and
exercise useful distinctions. They do **not** establish general option coverage, cross-model
reliability, factual accuracy of proposed implementations, hardware compliance, optimal priorities,
or production readiness. The injected-note example is one observed author response, not a security
evaluation. No implementation spike or timing/power benchmark was performed.

## Maintaining the prompt

When the graph contract changes, update the prompt alongside `schema.ts`, `categories.ts`,
`budgets.ts` and `validate.ts`, then exercise the changed semantics through the actual consumer.
Review the examples qualitatively for omitted approaches and evidence mistakes. Do not add tests
that merely search the Markdown for required phrases: they cannot show how an assistant interprets
the prompt. A future independent evaluation should retain full inputs/outputs, use explicit review
criteria and repeat across materially different requests before claiming broader effectiveness.

The checked-in graph and reusable prompt now use v3 universal categories and generic per-decision
limits. The earlier exercise references above retain their historical commit context.
