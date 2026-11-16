import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

export interface ViewerLocation {
  dir: string;
  found: boolean;
}

/** Locate the built viewer: FORKMAP_VIEWER_DIR, else the @forkmap/viewer package's dist. */
export function resolveViewerDir(): ViewerLocation {
  const override = process.env.FORKMAP_VIEWER_DIR;
  let dir: string;
  if (override) {
    dir = resolve(override);
  } else {
    const require = createRequire(import.meta.url);
    dir = join(dirname(require.resolve('@forkmap/viewer/package.json')), 'dist');
  }
  return { dir, found: existsSync(join(dir, 'index.html')) };
}
