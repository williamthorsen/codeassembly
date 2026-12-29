import { join } from 'node:path';

import type { FileSource } from '@williamthorsen/memex';

import { pathExists } from '../filesystem/exists.ts';
import { KbLayoutError } from './kb-layout-error.ts';
import { STORE_MANIFEST_FILE } from './store-layout.ts';

/** The on-disk layout of a store: `kb`'s own `content/` folders, or the memex format. */
export type StoreLayout = 'legacy' | 'memex';

/**
 * Reports a store's layout: `memex` when its root contains `store.yaml`, and `legacy` otherwise. Reads the root's
 * listing from `files` when the caller supplies one, and from the filesystem otherwise.
 */
export async function detectStoreLayout(storePath: string, files?: FileSource): Promise<StoreLayout> {
  const hasManifest =
    files === undefined
      ? await pathExists(join(storePath, STORE_MANIFEST_FILE))
      : (await files.listFiles()).includes(STORE_MANIFEST_FILE);
  return hasManifest ? 'memex' : 'legacy';
}

/**
 * Throws a {@link KbLayoutError} naming the operation when the store at `storePath` is not in the legacy layout. A
 * `remedy` is appended to the message, to name what to use in its place.
 */
export async function requireLegacyLayout(storePath: string, operation: string, remedy?: string): Promise<void> {
  const layout = await detectStoreLayout(storePath);
  if (layout === 'legacy') return;
  const refusal = `${storePath} is in the ${layout} layout, which ${operation} does not support yet`;
  throw new KbLayoutError({ storePath, layout, message: remedy === undefined ? refusal : `${refusal}; ${remedy}` });
}
