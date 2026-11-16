import '../zod-config';
import type { ForkGraph } from '@forkmap/core';
import ELK from 'elkjs/lib/elk.bundled.js';
import { analyzeGraph } from '../model/analysis';

const elk = new ELK();
const scope = self as unknown as Worker;

scope.addEventListener('message', (event: MessageEvent<{ id: number; graph: ForkGraph }>) => {
  const { id, graph } = event.data;
  analyzeGraph(graph, elk).then(
    (result) => scope.postMessage({ id, ok: true, result }),
    (error: unknown) => scope.postMessage({ id, ok: false, error: String(error) }),
  );
});
