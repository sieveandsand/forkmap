import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export interface ViewerLocation {
  dir: string;
  found: boolean;
}

/** Locate the built viewer: the @forkmap/viewer package's dist. */
export function resolveViewerDir(): ViewerLocation {
  const require = createRequire(import.meta.url);
  const dir = join(dirname(require.resolve('@forkmap/viewer/package.json')), 'dist');
  return { dir, found: existsSync(join(dir, 'index.html')) };
}
