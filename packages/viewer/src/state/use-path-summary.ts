import { useMemo } from 'react';
import { summarizePath } from '../model/path-summary';
import { useViewer } from './store';

/** Derived from the same atomic snapshot as the highlighted path, including live reloads. */
export function usePathSummary() {
  const index = useViewer((s) => s.index);
  const current = useViewer((s) => s.current);
  const recommended = useViewer((s) => s.recommended);
  const ranking = useViewer((s) => s.ranking);
  const picks = useViewer((s) => s.picks);
  return useMemo(
    () =>
      index && current && recommended
        ? summarizePath({ index, current, recommended, ranking, picks })
        : null,
    [index, current, recommended, ranking, picks],
  );
}
