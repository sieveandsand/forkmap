import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { useEffect, useMemo, useState, type DragEvent } from 'react';
import { bootstrap, openFile } from './data/source';
import { useShortcuts } from './hooks/useShortcuts';
import { Canvas, fitAll, frameGraph } from './components/Canvas';
import { Notice, SearchPalette, ShortcutsDialog, TopBar } from './components/chrome';
import { ComparePanel } from './components/panels/ComparePanel';
import { DetailPanel } from './components/panels/DetailPanel';
import { EvidencePane } from './components/panels/EvidencePane';
import { UniverseRail } from './components/panels/UniverseRail';
import {
  DropOverlay,
  EmptyState,
  ErrorState,
  InvalidState,
  LoadingState,
} from './components/states/states';
import { TooltipProvider } from './components/ui/primitives';
import { useViewer } from './state/store';

function Workspace() {
  const phase = useViewer((s) => s.phase);
  const railOpen = useViewer((s) => s.railOpen);
  const panel = useViewer((s) => s.panel);
  const evidence = useViewer((s) => s.evidence);
  const retained = useViewer((s) => s.graph !== null && s.layout !== null);
  const { zoomIn, zoomOut } = useReactFlow();
  const actions = useMemo(
    () => ({
      fit: () => frameGraph(),
      fitAll,
      zoomIn: () => void zoomIn({ duration: 160 }),
      zoomOut: () => void zoomOut({ duration: 160 }),
    }),
    [zoomIn, zoomOut],
  );
  useShortcuts(actions);

  if (phase === 'boot') return <div className="state" aria-busy="true" />;
  if (phase === 'empty') return <EmptyState />;
  if (phase === 'invalid' && !retained) return <InvalidState />;
  if (phase === 'error' && !retained) return <ErrorState />;
  if (phase === 'loading') return <LoadingState />;
  return (
    <div
      className={`workspace${railOpen ? ' has-rail' : ''}${panel ? ` has-panel panel-${panel}` : ''}${evidence ? ' has-evidence' : ''}`}
    >
      {railOpen ? <UniverseRail /> : null}
      <main className="stage" aria-label="Graph">
        <Canvas />
        {phase === 'invalid' ? <InvalidState /> : null}
        {phase === 'error' ? <ErrorState /> : null}
      </main>
      {panel === 'detail' ? <DetailPanel /> : null}
      {panel === 'compare' ? <ComparePanel /> : null}
      {evidence ? <EvidencePane /> : null}
      <SearchPalette />
    </div>
  );
}

export function App() {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    void bootstrap();
  }, []);
  const hasFile = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={200}>
      <ReactFlowProvider>
        <div
          className="app"
          onDragOver={(event) => {
            if (!hasFile(event)) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (event.currentTarget === event.target || !event.relatedTarget) setDragging(false);
          }}
          onDrop={(event) => {
            if (!hasFile(event)) return;
            event.preventDefault();
            setDragging(false);
            const file = event.dataTransfer.files[0];
            if (file) void openFile(file);
          }}
        >
          <TopBar />
          <Workspace />
          <ShortcutsDialog />
          <Notice />
          {dragging ? <DropOverlay /> : null}
        </div>
      </ReactFlowProvider>
    </TooltipProvider>
  );
}
