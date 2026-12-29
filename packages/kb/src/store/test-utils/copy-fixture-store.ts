import { join } from 'node:path';

import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { writeFiles } from '../../test-utils/write-files.ts';

/** Copies the fixture store of a layout into a fresh temp directory, which a writer may change; returns its path. */
export async function copyFixtureStore(layout: 'legacy' | 'memex'): Promise<string> {
  const root = await makeTempDir(`kb-${layout}-store-`);
  await writeFiles(root, await readDirectoryFiles(join(import.meta.dirname, '..', '__tests__', 'fixtures', layout)));
  return root;
}
