import { TriangleAlert, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { EXAMPLES } from '../../data/examples';
import { openExample, openFile } from '../../data/source';
import { plural } from '../../model/format';
import { useViewer } from '../../state/store';
import { Logo } from '../chrome';

function FileButton({ label = 'Open a graph file…' }: { label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className="button" onClick={() => input.current?.click()}>
        <Upload size={14} aria-hidden /> {label}
      </button>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void openFile(file);
          event.target.value = '';
        }}
      />
    </>
  );
}

export function EmptyState() {
  return (
    <div className="state">
      <div className="state-card is-wide">
        <Logo />
        <h1>Map every way to build it</h1>
        <p className="state-lead">
          forkmap shows a feature's implementation approaches as parallel universes: a few
          high-impact decisions, the options for each, and the tradeoffs that make one path better
          than another.
        </p>
        <div className="state-command">
          <span className="muted">Open a graph from your terminal</span>
          <code>forkmap open graph.json</code>
        </div>
        <div className="state-actions">
          <FileButton />
          <span className="muted small">or drop a .json file anywhere</span>
        </div>
        <div className="state-examples">
          <span className="eyebrow">Examples</span>
          {EXAMPLES.map((example) => (
            <button
              key={example.id}
              type="button"
              className="example"
              onClick={() => void openExample(example.id)}
            >
              <strong>{example.title}</strong>
              <span className="muted">{example.blurb}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LoadingState() {
  const payload = useViewer((s) => s.payload);
  const count =
    payload?.status === 'ok'
      ? payload.graph.decisions.length +
        payload.graph.decisions.reduce((n, d) => n + d.options.length, 0)
      : 0;
  return (
    <div className="state is-loading" aria-busy="true">
      <div className="skeleton" aria-hidden>
        {[0, 1, 2, 3].map((column) => (
          <div
            className="skeleton-column"
            key={column}
            style={{ animationDelay: `${column * 90}ms` }}
          >
            <span className="skeleton-node is-decision" />
            {[0, 1, 2].map((row) => (
              <span className="skeleton-node" key={row} />
            ))}
          </div>
        ))}
      </div>
      <p className="state-status" role="status">
        {count ? `Laying out ${plural(count, 'node')}…` : 'Loading graph…'}
      </p>
    </div>
  );
}

export function InvalidState() {
  const payload = useViewer((s) => s.payload);
  const origin = useViewer((s) => s.origin);
  const [copied, setCopied] = useState(false);
  if (!payload || payload.status !== 'invalid') return null;
  const text = payload.errors.map((e) => `${e.path}: ${e.message}`).join('\n');
  return (
    <div className="state">
      <div className="state-card is-wide is-error" role="alert" aria-labelledby="invalid-title">
        <div className="state-icon is-bad">
          <TriangleAlert size={18} aria-hidden />
        </div>
        <h1 id="invalid-title">This graph can't be shown yet</h1>
        <p className="state-lead">
          <span className="mono">{payload.source.name}</span> has{' '}
          {plural(payload.errors.length, 'problem')}.
          {origin === 'server' ? ' Fix the file and save; forkmap reloads it automatically.' : ''}
        </p>
        <ul className="issue-list">
          {payload.errors.slice(0, 50).map((issue, i) => (
            <li key={`${issue.path}-${i}`}>
              <code className="issue-path">{issue.path}</code>
              <span>{issue.message}</span>
            </li>
          ))}
        </ul>
        {payload.errors.length > 50 ? (
          <p className="muted small">…and {payload.errors.length - 50} more.</p>
        ) : null}
        <div className="state-actions">
          <button
            type="button"
            className="button"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => setCopied(true));
            }}
          >
            {copied ? 'Copied' : 'Copy errors'}
          </button>
          <FileButton label="Open another file…" />
        </div>
      </div>
    </div>
  );
}

export function ErrorState() {
  const message = useViewer((s) => s.loadError);
  return (
    <div className="state">
      <div className="state-card is-error" role="alert">
        <div className="state-icon is-bad">
          <TriangleAlert size={18} aria-hidden />
        </div>
        <h1>Something went wrong</h1>
        <p className="state-lead">{message ?? 'The graph could not be laid out.'}</p>
        <div className="state-actions">
          <button type="button" className="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    </div>
  );
}

export function DropOverlay() {
  return (
    <div className="drop-overlay" aria-hidden>
      <div className="drop-card">
        <Upload size={20} />
        Drop a forkmap graph to open it
      </div>
    </div>
  );
}
