import { join } from 'node:path';

import { type KbStoreReader, openKbStore } from '../store/open-kb-store.ts';
import { createMemoryFileSource } from './memory-file-source.ts';
import { readDirectoryFiles } from './read-directory-files.ts';

/** Opens the fixture store of a layout from memory, under the root `/<layout>`. */
export async function openFixtureStore(layout: 'legacy' | 'memex'): Promise<KbStoreReader> {
  const root = `/${layout}`;
  const files = await readDirectoryFiles(join(import.meta.dirname, '..', 'store', '__tests__', 'fixtures', layout));
  return openKbStore({ root, files: createMemoryFileSource(root, files) });
}
