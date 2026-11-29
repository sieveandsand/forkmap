import { Command } from 'cmdk';
import {
  Columns2,
  CornerDownRight,
  Keyboard,
  Moon,
  PanelLeft,
  Search,
  Split,
  Sun,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { STATUS_LABEL } from '../model/format';
import { useViewer } from '../state/store';
import { revealNode } from './Canvas';
import { IconButton, Kbd, STATUS_ICON, Tooltip } from './ui/primitives';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD_KEY = isMac ? '⌘' : 'Ctrl';

export function Logo() {
  return (
    <svg className="logo" viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" className="logo-bg" />
      <g
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="logo-stroke"
      >
        <path d="M9 16h5" />
        <path d="M14 16c3 0 3-6 7-6" />
        <path d="M14 16c3 0 3 6 7 6" />
      </g>
      <g className="logo-fill">
        <circle cx="8" cy="16" r="2.6" />
        <circle cx="23" cy="10" r="2.6" />
        <circle cx="23" cy="22" r="2.6" />
      </g>
    </svg>
  );
}

export function TopBar() {
  const graph = useViewer((s) => s.graph);
  const payload = useViewer((s) => s.payload);
  const origin = useViewer((s) => s.origin);
  const phase = useViewer((s) => s.phase);
  const theme = useViewer((s) => s.theme);
  const railOpen = useViewer((s) => s.railOpen);
  const panel = useViewer((s) => s.panel);
  const setTheme = useViewer((s) => s.setTheme);
  const setRailOpen = useViewer((s) => s.setRailOpen);
  const setSearchOpen = useViewer((s) => s.setSearchOpen);
  const setShortcutsOpen = useViewer((s) => s.setShortcutsOpen);
  const openCompare = useViewer((s) => s.openCompare);
  const closePanel = useViewer((s) => s.closePanel);
  const ready = phase === 'ready';

  return (
    <header className="topbar">
      <div className="topbar-left">
        <a className="brand" href="/" aria-label="forkmap home">
          <Logo />
          <span className="brand-name">forkmap</span>
        </a>
        {ready ? (
          <Tooltip content={railOpen ? 'Hide universes  [' : 'Show universes  ['}>
            <IconButton
              label="Toggle universes panel"
              active={railOpen}
              onClick={() => setRailOpen(!railOpen)}
            >
              <PanelLeft size={15} />
            </IconButton>
          </Tooltip>
        ) : null}
        {graph || payload ? (
          <div className="crumbs">
            <span className="crumb-sep" aria-hidden>
              /
            </span>
            <span className="crumb-title">{graph?.title ?? payload?.source.name}</span>
            {payload?.source && graph ? (
              <span className="crumb-source" title={payload.source.path ?? payload.source.name}>
                {origin === 'example' ? 'example' : payload.source.name}
              </span>
            ) : null}
            {origin === 'server' ? (
              <span className="live-dot" title="Live: reloads when the file changes">
                <span aria-hidden /> live
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      <div className="topbar-right">
        {ready ? (
          <>
            <button
              type="button"
              className="search-trigger"
              aria-label="Search decisions and options"
              onClick={() => setSearchOpen(true)}
            >
              <Search size={14} aria-hidden />
              <span>Search decisions and options</span>
              <Kbd>{MOD_KEY}K</Kbd>
            </button>
            <Tooltip content="Compare two universes  C">
              <button
                type="button"
                className={`button${panel === 'compare' ? ' is-active' : ''}`}
                aria-pressed={panel === 'compare'}
                onClick={() => (panel === 'compare' ? closePanel() : openCompare())}
              >
                <Columns2 size={14} aria-hidden /> Compare
              </button>
            </Tooltip>
          </>
        ) : null}
        <Tooltip content={`${theme === 'dark' ? 'Light' : 'Dark'} theme  T`}>
          <IconButton
            label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </IconButton>
        </Tooltip>
        <Tooltip content="Keyboard shortcuts  ?">
          <IconButton label="Keyboard shortcuts" onClick={() => setShortcutsOpen(true)}>
            <Keyboard size={15} />
          </IconButton>
        </Tooltip>
      </div>
    </header>
  );
}

export function SearchPalette() {
  const open = useViewer((s) => s.searchOpen);
  const setOpen = useViewer((s) => s.setSearchOpen);
  const graph = useViewer((s) => s.graph);
  const index = useViewer((s) => s.index);
  if (!graph || !index) return null;
  const go = (kind: 'decision' | 'option', id: string) => {
    setOpen(false);
    useViewer.getState().select({ kind, id });
    requestAnimationFrame(() => revealNode(id, { center: true, focus: true }));
  };
  return (
    <Command.Dialog
      open={open}
      onOpenChange={setOpen}
      label="Search decisions and options"
      className="palette"
      overlayClassName="palette-overlay"
      contentClassName="palette-content"
    >
      <div className="palette-input">
        <Search size={16} aria-hidden />
        <Command.Input placeholder="Search decisions, options, tradeoffs…" />
        <Kbd>Esc</Kbd>
      </div>
      <Command.List className="palette-list">
        <Command.Empty className="palette-empty">Nothing matches.</Command.Empty>
        <Command.Group heading="Decisions">
          {index.sequence.map((id) => {
            const decision = index.decisions.get(id);
            if (!decision) return null;
            return (
              <Command.Item
                key={id}
                value={`decision ${id} ${decision.title}`}
                keywords={[decision.question]}
                onSelect={() => go('decision', id)}
              >
                {decision.appliesWhen ? (
                  <CornerDownRight size={14} aria-hidden />
                ) : (
                  <Split size={14} aria-hidden />
                )}
                <span className="palette-item-text">
                  <span>{decision.title}</span>
                  <span className="muted">{decision.question}</span>
                </span>
              </Command.Item>
            );
          })}
        </Command.Group>
        <Command.Group heading="Options">
          {index.sequence.flatMap((decisionId) => {
            const decision = index.decisions.get(decisionId);
            return (decision?.options ?? []).map((option) => {
              const Icon = STATUS_ICON[option.status];
              return (
                <Command.Item
                  key={option.id}
                  value={`option ${option.id} ${option.title}`}
                  keywords={[
                    option.summary,
                    decision?.title ?? '',
                    ...option.tradeoffs.map((t) => t.claim),
                  ]}
                  onSelect={() => go('option', option.id)}
                >
                  <Icon size={14} aria-hidden className={`status-icon status-${option.status}`} />
                  <span className="palette-item-text">
                    <span>{option.title}</span>
                    <span className="muted">{decision?.title}</span>
                  </span>
                  <span className={`palette-status status-${option.status}`}>
                    {STATUS_LABEL[option.status]}
                  </span>
                </Command.Item>
              );
            });
          })}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}

const SHORTCUTS: [string[], string][] = [
  [[`${MOD_KEY}K`, '/'], 'Search decisions and options'],
  [['←', '→'], 'Move to the previous or next decision, including fanned-out Only-if cards'],
  [['↑', '↓'], "Move between the current decision's options"],
  [['Enter'], 'Add the focused option to the universe'],
  [['Tab'], 'Focus the next node or control'],
  [['C'], 'Compare universes'],
  [['R'], 'Reset to the recommended universe'],
  [['F'], 'Readable view of the graph'],
  [['Shift', 'F'], 'Fit the whole graph'],
  [['L'], 'Show all requires and excludes constraints'],
  [['+', '−'], 'Zoom in and out'],
  [['['], 'Show or hide the universes panel'],
  [['T'], 'Switch theme'],
  [['Esc'], 'Close evidence, the panel, or a dialog'],
  [['?'], 'Show these shortcuts'],
];

export function ShortcutsDialog() {
  const open = useViewer((s) => s.shortcutsOpen);
  const setOpen = useViewer((s) => s.setShortcutsOpen);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return (
    <dialog
      ref={dialog}
      className="dialog"
      aria-labelledby="shortcuts-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === dialog.current) setOpen(false);
      }}
    >
      <div className="dialog-head">
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <button type="button" className="button" onClick={() => setOpen(false)}>
          Done
        </button>
      </div>
      <ul className="shortcut-list">
        {SHORTCUTS.map(([keys, label]) => (
          <li key={label}>
            <span>{label}</span>
            <span className="shortcut-keys">
              {keys.map((key) => (
                <Kbd key={key}>{key}</Kbd>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </dialog>
  );
}

export function Notice() {
  const notice = useViewer((s) => s.notice);
  const visible = useRef<number | null>(null);
  useEffect(() => {
    if (!notice) return;
    visible.current = notice.id;
    const timer = setTimeout(() => {
      if (visible.current === notice.id) useViewer.setState({ notice: null });
    }, 3200);
    return () => clearTimeout(timer);
  }, [notice]);
  return (
    <div className="notice-region" role="status" aria-live="polite">
      {notice ? (
        <div className="notice" key={notice.id}>
          {notice.text}
        </div>
      ) : null}
    </div>
  );
}
