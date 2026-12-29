import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { KbDeclaredKeys } from '../config/config-schema.ts';
import { pathExists } from '../filesystem/exists.ts';
import { writeAtomic } from '../filesystem/write-atomic.ts';
import { requireLegacyLayout } from '../layout/detect-store-layout.ts';
import { CANONICAL_DIRECTORIES, CANONICAL_FILES } from './canonical-set.ts';

/**
 * What {@link scaffold} did about one canonical path: `created` when it was absent, `present` when it was left as
 * found, `replaced` when `force` overwrote it.
 */
export type ScaffoldAction = 'created' | 'present' | 'replaced';

/** One canonical path and what the scaffold did about it. */
export interface ScaffoldEntry {
  /** The store-relative path, directories with a trailing slash. */
  path: string;
  action: ScaffoldAction;
}

/**
 * Writes the canonical files and directories that every knowledge-base store contains, leaving an existing file as it
 * found it. Under `force`, a managed file is replaced with its seed; a seeded file, such as `.kb/config.yaml`, is the
 * store's once written and is never replaced. Directories are ensured either way, since a directory does not have any
 * content to replace.
 *
 * `name` is the store's name, which the `.agents/preferences.yaml` seed declares as the project slug. A `declaration`
 * is written into a `.kb/config.yaml` that this call creates, and its `scope` into a `README.md` that it creates.
 *
 * The function asserts nothing about the store's existence: A caller that requires one to exist, or requires one not
 * to, checks that itself. It throws a `KbLayoutError` on a store in the memex layout, whose canonical set differs.
 */
export async function scaffold(input: {
  storePath: string;
  name: string;
  force?: boolean;
  declaration?: KbDeclaredKeys;
}): Promise<readonly ScaffoldEntry[]> {
  const { storePath, force = false } = input;
  await requireLegacyLayout(storePath, 'scaffold');
  const seedInput = { name: input.name, declaration: input.declaration ?? {} };
  const entries: ScaffoldEntry[] = [];
  // A canonical file may live in a canonical directory, so writing it creates the directory; existence is read first,
  // so that the directory is reported as the call found it.
  const directoriesFound = new Set<string>();
  for (const directory of CANONICAL_DIRECTORIES) {
    if (await pathExists(join(storePath, directory))) directoriesFound.add(directory);
  }

  for (const file of CANONICAL_FILES) {
    const absolutePath = join(storePath, file.path);
    const exists = await pathExists(absolutePath);
    if (exists && !(force && file.ownership === 'managed')) {
      entries.push({ path: file.path, action: 'present' });
      continue;
    }
    // A store that is being created, or one that predates a canonical file, may lack the file's parent directory.
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeAtomic(absolutePath, file.render(seedInput));
    entries.push({ path: file.path, action: exists ? 'replaced' : 'created' });
  }

  for (const directory of CANONICAL_DIRECTORIES) {
    await mkdir(join(storePath, directory), { recursive: true });
    entries.push({ path: `${directory}/`, action: directoriesFound.has(directory) ? 'present' : 'created' });
  }

  return entries;
}
