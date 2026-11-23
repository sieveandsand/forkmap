import { parseRepoReference, repoEvidenceUrl, type Evidence } from '@forkmap/core';
import { ExternalLink, FileCode2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EVIDENCE_LABEL } from '../../model/format';
import { useViewer } from '../../state/store';
import { IconButton } from '../ui/primitives';

interface RepoFile {
  path: string;
  content: string;
  totalLines: number;
}

type FileState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'loaded'; file: RepoFile }
  | { status: 'error'; message: string };

function lineLabel(line?: number, endLine?: number): string | null {
  if (line === undefined) return null;
  return endLine !== undefined && endLine !== line ? `Lines ${line}-${endLine}` : `Line ${line}`;
}

export function EvidencePane() {
  const evidence = useViewer((s) => s.evidence);
  if (!evidence) return null;
  return <EvidenceContent key={`${evidence.kind}:${evidence.ref}`} evidence={evidence} />;
}

function EvidenceContent({ evidence }: { evidence: Evidence }) {
  const repo = useViewer((s) => s.graph?.repo);
  const origin = useViewer((s) => s.origin);
  const closeEvidence = useViewer((s) => s.closeEvidence);
  const body = useRef<HTMLDivElement>(null);
  const reference = evidence.kind === 'repo' ? parseRepoReference(evidence.ref) : null;
  const referencePath = reference?.path;
  const loadLocal = evidence.kind === 'repo' && referencePath !== undefined && origin === 'server';
  const [file, setFile] = useState<FileState>(
    loadLocal ? { status: 'loading' } : { status: 'idle' },
  );
  const webUrl = reference ? repoEvidenceUrl(repo, reference) : null;

  useEffect(() => {
    if (!loadLocal || !referencePath) return;
    const controller = new AbortController();
    void fetch(`/api/repo-file?path=${encodeURIComponent(referencePath)}`, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    }).then(
      async (response) => {
        if (controller.signal.aborted) return;
        if (!response.ok) {
          const result = (await response.json().catch(() => null)) as { error?: string } | null;
          setFile({
            status: 'error',
            message: result?.error ?? 'The repository file could not be opened.',
          });
          return;
        }
        setFile({ status: 'loaded', file: (await response.json()) as RepoFile });
      },
      () => {
        if (!controller.signal.aborted) {
          setFile({ status: 'error', message: 'The repository file could not be opened.' });
        }
      },
    );
    return () => controller.abort();
  }, [loadLocal, referencePath]);

  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    if (!reference?.line || file.status !== 'loaded') return;
    const row = body.current?.querySelector(`[data-line="${reference.line}"]`);
    if (row instanceof HTMLElement) {
      body.current?.scrollTo({ top: Math.max(0, row.offsetTop - 160) });
    }
  }, [evidence, file.status, reference?.line]);

  const range = reference ? lineLabel(reference.line, reference.endLine) : null;
  return (
    <aside className="evidence-pane" id="evidence-pane" aria-labelledby="evidence-title">
      <div className="panel-bar">
        <span className="panel-kind">Evidence · {EVIDENCE_LABEL[evidence.kind]}</span>
        <IconButton label="Close evidence" onClick={closeEvidence} className="panel-close">
          <X size={15} />
        </IconButton>
      </div>
      <div className="panel-body evidence-body" ref={body}>
        <div className="panel-hero">
          <span className="eyebrow">
            <FileCode2 size={12} aria-hidden /> Side-by-side evidence
          </span>
          <h2 className="panel-title" id="evidence-title">
            {evidence.kind === 'repo' && reference ? reference.path : evidence.ref}
          </h2>
          {range ? <p className="panel-question">{range} · inclusive</p> : null}
        </div>

        {evidence.kind === 'reasoning' && evidence.detail ? (
          <>
            <p className="panel-summary">{evidence.detail.summary}</p>
            {evidence.note ? <p className="panel-text">{evidence.note}</p> : null}
            <section className="panel-section">
              <h3>Reasoning</h3>
              <ol className="reasoning-steps">
                {evidence.detail.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
            {evidence.detail.assumptions?.length ? (
              <section className="panel-section">
                <h3>Assumptions</h3>
                <ul className="reasoning-list">
                  {evidence.detail.assumptions.map((assumption) => (
                    <li key={assumption}>{assumption}</li>
                  ))}
                </ul>
              </section>
            ) : null}
            {evidence.detail.limitations?.length ? (
              <section className="panel-section">
                <h3>Limitations</h3>
                <ul className="reasoning-list">
                  {evidence.detail.limitations.map((limitation) => (
                    <li key={limitation}>{limitation}</li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}

        {evidence.kind === 'document' ? (
          <>
            {evidence.note ? <p className="panel-summary">{evidence.note}</p> : null}
            <p className="panel-text">{evidence.ref}</p>
            {evidence.url ? (
              <a
                className="button evidence-external"
                href={evidence.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                Open original document <ExternalLink size={13} aria-hidden />
              </a>
            ) : null}
          </>
        ) : null}

        {evidence.kind === 'repo' && reference ? (
          <>
            {evidence.note ? <p className="panel-summary">{evidence.note}</p> : null}
            {webUrl ? (
              <a
                className="button evidence-external"
                href={webUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                Open repository web view <ExternalLink size={13} aria-hidden />
              </a>
            ) : null}
            {file.status === 'loading' ? (
              <p className="muted" role="status">
                Opening local file…
              </p>
            ) : null}
            {file.status === 'error' ? <p className="callout is-bad">{file.message}</p> : null}
            {file.status === 'loaded' ? (
              <div
                className="repo-code"
                role="region"
                aria-label={`${reference.path}${range ? `, ${range}` : ''}`}
              >
                {file.file.content.split('\n').map((text, index) => {
                  const line = index + 1;
                  const selected =
                    reference.line !== undefined &&
                    line >= reference.line &&
                    line <= (reference.endLine ?? reference.line);
                  return (
                    <span
                      className={`repo-line${selected ? ' is-selected' : ''}`}
                      data-line={line}
                      key={line}
                    >
                      <span className="repo-line-number" aria-hidden>
                        {line}
                      </span>
                      <code>{text || ' '}</code>
                    </span>
                  );
                })}
              </div>
            ) : null}
            {file.status === 'idle' && origin !== 'server' ? (
              <p className="muted small">
                {webUrl
                  ? 'Open the repository web view to inspect this file.'
                  : 'Open this graph with `forkmap open` to inspect local repository files.'}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </aside>
  );
}
