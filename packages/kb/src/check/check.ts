import { join } from 'node:path';

import type { KbConfig, StoreVisibility } from '../config/config-schema.ts';
import { loadKbConfig } from '../config/load-config.ts';
import { tryLoadKbRegistry } from '../discovery/load-registry.ts';
import { type KbGit, realGit } from '../git/git.ts';
import { detectStoreLayout, type StoreLayout } from '../layout/detect-store-layout.ts';
import { CONFIG_FILE, resolveKbDir, TAXONOMY_FILE } from '../layout/index.ts';
import { configFindings } from '../lints/config.ts';
import { pathsFindings } from '../lints/paths.ts';
import { isSourceRecordPath, sourceFindings } from '../lints/sources.ts';
import { tagAliasFindings } from '../lints/tag-alias.ts';
import { taxonomyFindings } from '../lints/taxonomy.ts';
import { loadAliases } from '../tags/load-aliases.ts';
import { loadTaxonomy } from '../taxonomy/load-taxonomy.ts';
import type { Finding, KbRoot } from '../types.ts';
import { checkVaultIntegrity, type ForeignStore } from '../vault-integrity/check-vault-integrity.ts';
import { checkMemexStore, type HistoryBase } from './check-memex.ts';
import { type EnumeratedNote, enumerateNotes } from './enumerate.ts';
import { collectStorePrefixes, resolveForeignStores } from './resolve-foreign-stores.ts';

export interface CheckResult {
  /** The store's layout, which decides the rules that the run applied. */
  layout: StoreLayout;
  /** The effective `KbConfig` that the run used: loaded from `.kb/config.yaml`, or `defaultKbConfig` when absent. */
  config: KbConfig;
  /**
   * Every note selected by the store's `config.targets` and, inside a git working tree, not ignored by the repository,
   * in walk order.
   */
  notes: readonly EnumeratedNote[];
  findings: readonly Finding[];
}

/**
 * Runs the store's config-driven check: load `.kb/config.yaml`, `.kb/tag-aliases.yaml`, and `.kb/taxonomy.yaml`,
 * enumerate notes under the config's `targets`/`exclude`, and compose whole-vault integrity and taxonomy drift with
 * the type-blind per-note lints across them. Frontmatter validity is owned by the record types at write time, so
 * the check doesn't re-validate frontmatter here, except under `content/sources/`: A source record is immutable
 * evidence, so the check validates it, its digest, and the citations of it. A source record's body is a verbatim
 * external document, so neither its links nor its paths are linted.
 *
 * A `[[store:Target]]` link resolves against the store named by its prefix rather than this one. Those stores are looked
 * up in the merged `kb.yaml` registry, which is read from `~/.agents/kb.yaml` and from `cwd`'s project-local registry.
 * Because `cwd` defaults to the store root, a caller that supplies none still resolves against the user-global
 * registry. Only the stores that this store's own links name are consulted.
 *
 * Returns the effective config alongside the enumerated notes and findings, so that a consumer can layer its own
 * detectors over the same enumeration without walking the tree twice, and can read the resolved `targets`/`exclude`
 * without re-loading `.kb/config.yaml`.
 *
 * A store in the memex layout is checked by {@link checkMemexStore} instead, which applies memex's validation and the
 * layout-neutral lints in place of the link and source rules above.
 *
 * `history` names the base with which a memex store's observations and sources are compared, or why it could not be
 * resolved; without it, the run does not compare them. The legacy layout ignores it.
 *
 * A structural defect in any loaded file throws a `KbLoaderError` (the loaders' own contract); the caller decides how
 * to report it.
 * Any other error from enumeration or the checks propagates unchanged; it is never relabeled as a config defect.
 *
 * `git` performs the repository queries for this store and every qualified store, and defaults to running git.
 */
export async function check(input: {
  kbRoot: string;
  cwd?: string;
  home?: string;
  git?: KbGit;
  history?: HistoryBase;
}): Promise<CheckResult> {
  if ((await detectStoreLayout(input.kbRoot)) === 'memex') {
    const history = input.history;
    return {
      layout: 'memex',
      ...(await checkMemexStore({ kbRoot: input.kbRoot, ...(history !== undefined && { history }) })),
    };
  }
  const git = input.git ?? realGit;
  const kbRoot: KbRoot = { path: input.kbRoot, kbDir: resolveKbDir(input.kbRoot) };

  const [config, aliases, taxonomy] = await Promise.all([
    loadKbConfig({ kbRoot }),
    loadAliases({ kbRoot }),
    loadTaxonomy({ kbRoot }),
  ]);

  const notes = await enumerateNotes({ kbRoot: input.kbRoot, config, git });

  const qualified = await resolveQualifiedStores({
    notes: notes.filter((note) => !isSourceRecordPath(note.relativePath)),
    git,
    projectDir: input.cwd ?? input.kbRoot,
    sourceVisibility: config.visibility,
    ...(input.home !== undefined && { home: input.home }),
  });

  const findings: Finding[] = [
    ...registryFindings(qualified.registryError),
    ...checkVaultIntegrity(
      notes.map((note) => ({ ...note, verbatim: isSourceRecordPath(note.relativePath) })),
      { foreignStores: qualified.foreignStores, sourceVisibility: config.visibility },
    ),
    ...taxonomyFindings({ notes, taxonomy, config, taxonomyPath: join(input.kbRoot, TAXONOMY_FILE) }),
    ...configFindings({ config, configPath: join(input.kbRoot, CONFIG_FILE) }),
    ...sourceFindings(notes),
    ...notes.flatMap((note) => [
      ...tagAliasFindings(note, aliases),
      ...(isSourceRecordPath(note.relativePath) ? [] : pathsFindings(note)),
    ]),
  ];

  return { layout: 'legacy', config, notes, findings };
}

// region | Helpers

/** Reports a registry that would not load, which leaves every store-qualified link in the run unresolvable. */
function registryFindings(error: string | undefined): Finding[] {
  if (error === undefined) return [];
  return [
    {
      path: KB_REGISTRY_LABEL,
      scope: 'vault',
      rule: 'wikilinks.registry-unloadable',
      severity: 'error',
      message: `store-qualified links cannot resolve: ${error}`,
    },
  ];
}

/**
 * Looks up the stores that a run's links qualify. A run whose links name none doesn't read the registry at all, so a
 * store without cross-store links neither performs the lookup nor reports a defect in a registry elsewhere on the
 * machine.
 */
async function resolveQualifiedStores(input: {
  notes: readonly EnumeratedNote[];
  git: KbGit;
  projectDir: string;
  sourceVisibility: StoreVisibility;
  home?: string;
}): Promise<{ foreignStores: ReadonlyMap<string, ForeignStore>; registryError?: string }> {
  const prefixes = collectStorePrefixes(input.notes);
  if (prefixes.size === 0) return { foreignStores: new Map() };

  const registry = await tryLoadKbRegistry({
    projectDir: input.projectDir,
    ...(input.home !== undefined && { home: input.home }),
  });
  // A registry that did not load leaves every store unconsulted, which the empty map reports. Resolving
  // against its empty entry list instead would claim each store is unregistered, which the run cannot know.
  if (registry.error !== undefined) return { foreignStores: new Map(), registryError: registry.error };

  const foreignStores = await resolveForeignStores({
    git: input.git,
    prefixes,
    registry: registry.config,
    sourceVisibility: input.sourceVisibility,
  });
  return { foreignStores };
}

/**
 * Names the registry in a finding's `path`, which doesn't stand for any single file on disk once the two tiers are
 * merged.
 */
const KB_REGISTRY_LABEL = 'kb.yaml';

// endregion | Helpers
