import { stat } from 'node:fs/promises';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { isAtLeastAsShareable, type StoreVisibility } from '../config/config-schema.ts';
import { loadKbConfig } from '../config/load-config.ts';
import { readStoreSettings } from '../config/read-store-settings.ts';
import type { KbGit } from '../git/git.ts';
import { detectStoreLayout, resolveKbDir } from '../layout/index.ts';
import type { KbRegistry } from '../types.ts';
import { buildVaultIndex } from '../vault-integrity/build-vault-index.ts';
import type { ForeignStore } from '../vault-integrity/check-vault-integrity.ts';
import { scanWikilinks } from '../vault-integrity/wikilink-parse.ts';
import { enumerateNotePaths } from './enumerate.ts';

/**
 * Collects the distinct store names that a note set's wikilinks qualify, so that a check run consults only the stores
 * that its own links name. It calls {@link scanWikilinks}, the same walk that later evaluates the links, so a
 * store-shaped prefix inside a code sample doesn't select any store and the two cannot disagree on what counts as a
 * qualified link.
 */
export function collectStorePrefixes(notes: readonly { body: string }[]): Set<string> {
  const prefixes = new Set<string>();
  for (const note of notes) {
    for (const { store } of scanWikilinks(note.body)) {
      if (store !== undefined) prefixes.add(store);
    }
  }
  return prefixes;
}

/**
 * Resolves each store name that a run's links qualify against the merged registry, reading only note paths and each
 * store's own `.kb/config.yaml`, or `store.yaml` in the memex layout: A foreign store is enumerated under its own
 * `targets`/`exclude` and its own repository's ignore rules, as it would be under its own check run, and the function
 * doesn't open any foreign note.
 *
 * A store that cannot be read (absent from this machine, or with a config file that will not load) resolves
 * `unavailable` rather than throwing, so that one unrelated store cannot fail the run. So does a permitted store in
 * the memex layout, whose visibility comes from its `store.yaml`: A link by title cannot resolve to a memex record.
 */
export async function resolveForeignStores(input: {
  git: KbGit;
  prefixes: Iterable<string>;
  registry: KbRegistry;
  sourceVisibility: StoreVisibility;
}): Promise<Map<string, ForeignStore>> {
  const resolved = new Map<string, ForeignStore>();
  for (const prefix of input.prefixes) {
    resolved.set(prefix, await resolveOne(prefix, input.registry, input.sourceVisibility, input.git));
  }
  return resolved;
}

// region | Helpers

/** Applies the disclosure check to a memex-layout store and reports a permitted one as unavailable. */
async function resolveMemexStore(storePath: string, sourceVisibility: StoreVisibility): Promise<ForeignStore> {
  let visibility: StoreVisibility;
  try {
    ({ visibility } = await readStoreSettings(storePath));
  } catch (error) {
    return { status: 'unavailable', reason: describeError(error) };
  }
  if (!isAtLeastAsShareable({ source: sourceVisibility, target: visibility })) {
    return { status: 'disallowed', visibility };
  }
  return {
    status: 'unavailable',
    reason: `${storePath} is in the memex layout, which a link by title cannot resolve into`,
  };
}

/** Resolves one store name, reporting why it didn't yield an index rather than throwing. */
async function resolveOne(
  prefix: string,
  registry: KbRegistry,
  sourceVisibility: StoreVisibility,
  git: KbGit,
): Promise<ForeignStore> {
  const entry = registry.entries.find((candidate) => candidate.name === prefix);
  if (entry === undefined) return { status: 'unknown' };

  try {
    const stats = await stat(entry.path);
    if (!stats.isDirectory()) return { status: 'unavailable', reason: `${entry.path} is not a directory` };
  } catch (error) {
    return { status: 'unavailable', reason: `${entry.path} could not be read: ${describeError(error)}` };
  }

  if ((await detectStoreLayout(entry.path)) === 'memex') return resolveMemexStore(entry.path, sourceVisibility);

  let config;
  try {
    config = await loadKbConfig({ kbRoot: { path: entry.path, kbDir: resolveKbDir(entry.path) } });
  } catch (error) {
    return { status: 'unavailable', reason: describeError(error) };
  }

  if (!isAtLeastAsShareable({ source: sourceVisibility, target: config.visibility })) {
    return { status: 'disallowed', visibility: config.visibility };
  }

  const paths = await enumerateNotePaths({ kbRoot: entry.path, config, git });
  return { status: 'resolved', index: buildVaultIndex(paths.map((path) => ({ path }))) };
}

// endregion | Helpers
