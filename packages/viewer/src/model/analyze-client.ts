import type { ForkGraph } from '@forkmap/core';
import { analyzeGraph, type Analysis } from './analysis';

type Reply = { id: number; ok: true; result: Analysis } | { id: number; ok: false; error: string };

let worker: Worker | null | undefined;
let nextId = 1;
const pending = new Map<number, { resolve: (a: Analysis) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL('../worker/analysis.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (event: MessageEvent<Reply>) => {
      const reply = event.data;
      const entry = pending.get(reply.id);
      if (!entry) return;
      pending.delete(reply.id);
      if (reply.ok) entry.resolve(reply.result);
      else entry.reject(new Error(reply.error));
    });
    worker.addEventListener('error', () => {
      for (const entry of pending.values()) entry.reject(new Error('Layout worker failed'));
      pending.clear();
      worker = null;
    });
  } catch {
    worker = null;
  }
  return worker;
}

async function analyzeInline(graph: ForkGraph): Promise<Analysis> {
  const { default: ELK } = await import('elkjs/lib/elk.bundled.js');
  return analyzeGraph(graph, new ELK());
}

/** Lay out and rank a graph off the main thread, falling back to inline work. */
export function analyze(graph: ForkGraph): Promise<Analysis> {
  const w = getWorker();
  if (!w) return analyzeInline(graph);
  const id = nextId++;
  return new Promise<Analysis>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ id, graph });
  }).catch(() => analyzeInline(graph));
}
