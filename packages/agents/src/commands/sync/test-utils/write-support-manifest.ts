import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { CONTENT_MANIFEST_FILENAME } from '../../../lib/content-root-manifest.ts';

/**
 * Writes the content manifest of the root at `dir`, declaring `relPaths` under `support:`, so that a fixture's support
 * files are delivered without a body that cites them. An empty list writes a manifest that declares none.
 */
export async function writeSupportManifest(dir: string, relPaths: ReadonlyArray<string>): Promise<void> {
  const support = relPaths.length === 0 ? '' : `support:\n${relPaths.map((relPath) => `  - ${relPath}\n`).join('')}`;
  await writeFile(path.join(dir, CONTENT_MANIFEST_FILENAME), `format: 4\n${support}`, 'utf8');
}
