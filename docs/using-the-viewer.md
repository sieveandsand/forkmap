# Using the viewer

## Find your way around

The feature starts on the left, followed by a column for each top-level decision and its options.
Conditional (**Only if**) decisions stack behind the decision that unlocks them, like a deck, so
each column relates to a single decision. Until you pick an option that unlocks one, it stays
tucked behind: only its rim shows at the front card's top right, and options that would unlock it
carry an **Unlocks** tag naming it. Pick one of those options and the card is pushed back and fanned
out to the back right, drawn in perspective, smaller and higher the further back it sits; the
columns after it move over to make room. To keep the deck readable, the dashed unlock line is drawn
only from the picked option (or one you hover), and lines out of a fanned card show only where the
current picks let it lead. A `requires` or `excludes` link to an option on a tucked card ends at
that card's rim.
In the left rail, your priorities sit above **Ranked universes**,
which starts collapsed; expand it to browse and compare the alternatives.
The minimap helps you cross a large graph; <kbd>F</kbd> returns to a readable view and
<kbd>Shift</kbd>+<kbd>F</kbd> fits the whole graph.

The arrow keys follow the same layout. Left and right step across the decisions in flow order,
visiting each decision and then the Only-if cards fanned out to its back right; cards still tucked
behind are not drawn, so the arrows pass over them (the front card and the **Unlocks** tags name
them). Up and down step through the current card, from its header through its options. While an
option has keyboard focus, a softer ring marks its decision. Moving does not change the universe;
<kbd>Enter</kbd> picks the focused option.
When nothing has focus, the first arrow key press starts on the selected node or the first decision,
unless you last clicked outside the graph, where the arrows keep scrolling panels as usual.

Option details group tradeoffs under six collapsible categories, with score previews and evidence
beneath each claim. Decision details show an options-by-priority matrix. Local evidence opens
beside the graph; web documents open in a new tab. Press <kbd>Esc</kbd> to close evidence before
closing the detail panel.

| Shortcut                                     | Action                                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| <kbd>⌘K</kbd> / <kbd>Ctrl</kbd>+<kbd>K</kbd> | Search decisions and options.                                                                                      |
| <kbd>←</kbd> / <kbd>→</kbd>                  | Move to the previous or next decision, through any fanned-out Only-if cards, from the feature to the path summary. |
| <kbd>↑</kbd> / <kbd>↓</kbd>                  | Move between the current card's options; <kbd>↑</kbd> from the first returns to its header.                        |
| <kbd>Enter</kbd>                             | Pick the focused option.                                                                                           |
| <kbd>C</kbd>                                 | Compare universes.                                                                                                 |
| <kbd>L</kbd>                                 | Show all `requires` and `excludes` links; hovering or selecting an option shows its own links.                     |
| <kbd>T</kbd>                                 | Switch between dark and light themes.                                                                              |
| <kbd>?</kbd>                                 | Open the full shortcut list.                                                                                       |

To browse the examples without attaching a graph file, run `pnpm dev` and open the local URL it
prints. The empty state offers both examples, a file picker, and drag-and-drop for your own JSON.

## Read the path summary

The digest updates as you change choices. Expand it for gains, costs, concerns, unverified budget
checks, changes from recommended, and exceptions that may require another choice. Its text comes
from the graph's authored content; the viewer does not generate new reasoning.

How scores, the recommended path, and budget checks are computed is described in
[How ranking and constraints work](ranking-and-constraints.md).
