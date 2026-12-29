import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { StoreVisibility as MemexStoreVisibility } from '@williamthorsen/memex';
import { describeError } from '@williamthorsen/toolbelt.errors';
import { parse } from 'yaml';

import { STORE_MANIFEST_FILE } from '../layout/store-layout.ts';
import { isRecord } from '../type-guards.ts';
import type { StoreVisibility } from './config-schema.ts';
import { KbLoaderError } from './kb-loader-error.ts';

/** The settings of a memex-layout store that `kb` reads from its `store.yaml`. */
export interface StoreSettings {
  scope?: string;
  visibility: StoreVisibility;
}

/**
 * Maps a memex visibility onto `kb`'s: `kb` does not distinguish a public store from a shared one, because both are
 * written to be publishable.
 */
export function mapMemexVisibility(visibility: MemexStoreVisibility): StoreVisibility {
  return visibility === 'private' ? 'private' : 'shared';
}

/**
 * Reads `scope` and `visibility` from the `store.yaml` of the memex-layout store at `storePath`. A `scope` that is
 * empty or not a string is absent, and a `visibility` that is absent or not one of memex's values reads as `private`,
 * the direction in which a disclosure check refuses. Throws a {@link KbLoaderError} when the file is not a YAML
 * mapping; other I/O errors propagate.
 */
export async function readStoreSettings(storePath: string): Promise<StoreSettings> {
  const path = join(storePath, STORE_MANIFEST_FILE);
  const text = await readFile(path, 'utf8');
  let parsed: unknown;
  try {
    parsed = parse(text);
  } catch (error) {
    throw new KbLoaderError(`${path}: malformed YAML: ${describeError(error)}`, { cause: error });
  }
  if (!isRecord(parsed)) throw new KbLoaderError(`${path}: store.yaml is not a mapping`);

  const { scope, visibility } = parsed;
  return {
    ...(typeof scope === 'string' && scope !== '' && { scope }),
    visibility: isMemexVisibility(visibility) ? mapMemexVisibility(visibility) : 'private',
  };
}

// region | Helpers

/** Memex's store visibilities. */
const MEMEX_VISIBILITIES: ReadonlySet<unknown> = new Set<MemexStoreVisibility>(['private', 'public', 'shared']);

/** Reports whether a value is one of memex's store visibilities. */
function isMemexVisibility(value: unknown): value is MemexStoreVisibility {
  return MEMEX_VISIBILITIES.has(value);
}

// endregion | Helpers
