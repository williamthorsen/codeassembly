import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { KbDeclaration } from '../config/config-schema.ts';
import { pathExists } from '../filesystem/exists.ts';
import { writeAtomic } from '../filesystem/write-atomic.ts';
import {
  ALIASES_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  PRETTIER_CONFIG_FILE,
} from '../layout/index.ts';
import { renderAliasesSeed, renderConfigSeed, renderEditorconfigSeed, renderPrettierSeed } from './render-seeds.ts';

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
 * found it unless `force` is set. Directories are ensured either way, since a directory does not have any content to
 * replace.
 *
 * A `declaration` is written into `.kb/config.yaml` alone; without one, that file is the commented stub.
 *
 * The function asserts nothing about the store: A caller that requires one to exist, or requires one not to, checks
 * that itself.
 */
export async function scaffold(input: {
  storePath: string;
  force?: boolean;
  declaration?: KbDeclaration;
}): Promise<readonly ScaffoldEntry[]> {
  const { storePath, force = false } = input;
  const seedInput = input.declaration === undefined ? {} : { declaration: input.declaration };
  const entries: ScaffoldEntry[] = [];

  for (const file of CANONICAL_FILES) {
    const absolutePath = join(storePath, file.path);
    const exists = await pathExists(absolutePath);
    if (exists && !force) {
      entries.push({ path: file.path, action: 'present' });
      continue;
    }
    // A canonical file's parent is the store root or `.kb/`, and a store that is being created may have neither yet.
    await mkdir(dirname(absolutePath), { recursive: true });
    await writeAtomic(absolutePath, file.render(seedInput));
    entries.push({ path: file.path, action: exists ? 'replaced' : 'created' });
  }

  for (const directory of CANONICAL_DIRECTORIES) {
    const absolutePath = join(storePath, directory);
    const exists = await pathExists(absolutePath);
    await mkdir(absolutePath, { recursive: true });
    entries.push({ path: `${directory}/`, action: exists ? 'present' : 'created' });
  }

  return entries;
}

// region | Helpers

// The canonical set: what a store contains regardless of when it was created. `kb create` and `kb scaffold` both write
// it from here, so a file added to either list is written by both commands and neither can drift from the other.
//
// `.kb/taxonomy.yaml` is not canonical: `kb taxonomy init` derives its content from a store's notes rather
// than writing a fixed template. Nor is `content/assertions/`: `kb-add` creates its target folder on demand.

const CANONICAL_DIRECTORIES: readonly string[] = [CONTENT_DIR, EVENTS_DIR];

const CANONICAL_FILES: readonly { path: string; render: (input: { declaration?: KbDeclaration }) => string }[] = [
  { path: EDITORCONFIG_FILE, render: renderEditorconfigSeed },
  { path: CONFIG_FILE, render: renderConfigSeed },
  { path: ALIASES_FILE, render: renderAliasesSeed },
  { path: PRETTIER_CONFIG_FILE, render: renderPrettierSeed },
];

// endregion | Helpers
