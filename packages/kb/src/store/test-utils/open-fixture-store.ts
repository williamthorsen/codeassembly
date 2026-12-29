import { join } from 'node:path';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { type KbStoreReader, openKbStore } from '../open-kb-store.ts';

/** Opens the fixture store of a layout from memory, under the root `/<layout>`. */
export async function openFixtureStore(layout: 'legacy' | 'memex'): Promise<KbStoreReader> {
  const root = `/${layout}`;
  const files = await readDirectoryFiles(join(import.meta.dirname, '..', '__tests__', 'fixtures', layout));
  return openKbStore({ root, files: createMemoryFileSource(root, files) });
}
