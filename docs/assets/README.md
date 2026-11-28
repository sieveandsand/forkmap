# README showcase assets

These assets show the real local Forkmap viewer built from commit `efe9698`, using
[`s32k344-keyless-entry.forkmap.json`](../../examples/s32k344-keyless-entry.forkmap.json).
The graph's scores, estimates, and budget checks are example data, not measured implementation
outcomes.

- `showcase.gif`: a 23-second loop assembled from six viewport captures at 1440 × 1000. Open the
  bundled S32K344 example, inspect **Access technology**, select **BLE / UWB digital key**, follow
  the path to **Path summary**, and expand it. Frames pause for reading; this is an edited sequence
  of actual viewer states, not a continuous recording.
- `path-summary.png`: the expanded summary pane from the same custom path, captured with a taller
  viewport and cropped to the pane so the changes, gains, costs, unverified check, and production
  concerns can be read without animation.

To refresh them, run `pnpm install`, `pnpm build`, and `pnpm dev` from the repository root. Open the
local viewer and repeat the sequence above in the dark theme. Keep the README's example-data
captions with the assets; do not substitute measured-outcome claims for the authored judgments.
