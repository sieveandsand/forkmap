import { useEffect } from 'react';
import { useViewer } from '../state/store';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Global single-key shortcuts. Arrow-key navigation lives on the canvas. */
export function useShortcuts(actions: {
  fit: () => void;
  fitAll: () => void;
  zoomIn: () => void;
  zoomOut: () => void;
}): void {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useViewer.getState();
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        if (state.phase !== 'ready') return;
        event.preventDefault();
        state.setSearchOpen(!state.searchOpen);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTyping(event.target) || state.searchOpen || state.shortcutsOpen) return;
      const ready = state.phase === 'ready';
      switch (event.key) {
        case '/':
          if (!ready) return;
          event.preventDefault();
          state.setSearchOpen(true);
          return;
        case '?':
          event.preventDefault();
          state.setShortcutsOpen(true);
          return;
        case 't':
        case 'T':
          state.setTheme(state.theme === 'dark' ? 'light' : 'dark');
          return;
        case 'Escape':
          if (state.evidence) {
            state.closeEvidence();
          } else if (state.panel) {
            state.closePanel();
          } else if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
          }
          return;
      }
      if (!ready) return;
      switch (event.key) {
        case 'f':
          actions.fit();
          return;
        case 'F':
          actions.fitAll();
          return;
        case 'l':
        case 'L':
          state.setShowConstraints(!state.showConstraints);
          return;
        case 'c':
        case 'C':
          if (state.panel === 'compare') state.closePanel();
          else state.openCompare();
          return;
        case 'r':
        case 'R':
          state.resetUniverse();
          return;
        case '[':
          state.setRailOpen(!state.railOpen);
          return;
        case '=':
        case '+':
          actions.zoomIn();
          return;
        case '-':
        case '_':
          actions.zoomOut();
          return;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions]);
}
