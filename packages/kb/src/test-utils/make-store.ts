import { mkdir } from 'node:fs/promises';

import { CONFIG_FILE, resolveKbDir, STORE_MANIFEST_FILE } from '../layout/index.ts';
import { makeTempDir } from './make-temp-dir.ts';
import { writeFiles } from './write-files.ts';

/** A `.kb/config.yaml` body that declares `scope` and `kind`, so that checking the store reports no `config.*` rule. */
export const DECLARED_CONFIG = 'scope: Notes for a test store.\nkind: domain\n';

/**
 * Creates a temp store with an initialized `.kb/` and the given `relativePath → content` files; returns its path. The
 * store's `.kb/config.yaml` is {@link DECLARED_CONFIG} unless `files` supplies one.
 */
export async function makeStore(files: Record<string, string>): Promise<string> {
  const root = await makeTempDir('kb-store-');
  await mkdir(resolveKbDir(root), { recursive: true });
  await writeFiles(root, { [CONFIG_FILE]: DECLARED_CONFIG, ...files });
  return root;
}

/** Creates a temp store as {@link makeStore} does, with a `store.yaml` that puts it in the memex layout. */
export async function makeMemexStore(files: Record<string, string> = {}): Promise<string> {
  return makeStore({ [STORE_MANIFEST_FILE]: 'spec-version: 1\n', ...files });
}
