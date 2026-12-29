import { join } from 'node:path';

import { makeTempDir } from './make-temp-dir.ts';
import { readDirectoryFiles } from './read-directory-files.ts';
import { writeFiles } from './write-files.ts';

/** Copies the fixture store of a layout into a fresh temp directory, which a writer may change; returns its path. */
export async function copyFixtureStore(layout: 'legacy' | 'memex'): Promise<string> {
  const root = await makeTempDir(`kb-${layout}-store-`);
  await writeFiles(
    root,
    await readDirectoryFiles(join(import.meta.dirname, '..', 'store', '__tests__', 'fixtures', layout)),
  );
  return root;
}
