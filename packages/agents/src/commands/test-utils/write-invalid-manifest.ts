import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { getManifestPath } from '../../lib/manifest.ts';

/** Writes a manifest under `baseDir` that parses as JSON but does not have the current schema's shape. */
export async function writeInvalidManifest(baseDir: string): Promise<string> {
  const manifestPath = getManifestPath(baseDir);
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify({ wrong: 'shape' }), 'utf8');
  return manifestPath;
}
