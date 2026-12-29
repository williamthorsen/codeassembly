import { readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

import { findPackageRoot } from '@williamthorsen/toolbelt.packaging';

import type { KbDeclaredKeys } from '../config/config-schema.ts';
import type { StoreLayout } from '../layout/detect-store-layout.ts';
import {
  ALIASES_FILE,
  CI_WORKFLOW_FILE,
  CLAUDE_MEMORY_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  GITIGNORE_FILE,
  LEFTHOOK_FILE,
  MEMEX_OBSERVATIONS_DIR,
  MEMEX_SOURCES_DIR,
  MEMEX_SOURCES_GITATTRIBUTES_FILE,
  PREFERENCES_FILE,
  PRETTIER_CONFIG_FILE,
  README_FILE,
  RECORDS_DIR,
  SCHEMA_COPY_FILES,
  SOURCES_DIR,
  SOURCES_GITATTRIBUTES_FILE,
} from '../layout/index.ts';
import {
  renderAliasesSeed,
  renderCiWorkflowSeed,
  renderClaudeMemorySeed,
  renderConfigSeed,
  renderEditorconfigSeed,
  renderGitignoreSeed,
  renderLefthookSeed,
  renderMemexPrettierSeed,
  renderPreferencesSeed,
  renderPrettierSeed,
  renderReadmeSeed,
  renderSourcesGitattributesSeed,
} from './render-seeds.ts';

// The canonical set: what a store contains regardless of when it was created. `kb create`, `kb scaffold`, and the kb
// readyup kit all read it from here, so a file added to the list is written by both commands and checked by the kit.
// A store's layout selects its set: Most files belong to both layouts, and the rest to one.
//
// `.kb/taxonomy.yaml` is not canonical: `kb taxonomy init` derives its content from a store's notes rather than
// writing a fixed template. Nor is an assertions folder: The assertion writers create their target folder on demand.
// Nor is a memex store's `store.yaml`, which declares the store's identity and record types.

/**
 * Who owns a canonical file's content. kb owns a `managed` file whole: `kb scaffold --force` replaces it, and the kit
 * reports one that differs from its seed. A `seeded` file is the store's once written: kb writes it only when it is
 * absent, and the kit reports only its absence.
 */
export type CanonicalFileOwnership = 'managed' | 'seeded';

/** What a seed renderer may draw on: the store's name and the keys that its `.kb/config.yaml` declares. */
export interface SeedInput {
  name: string;
  declaration?: KbDeclaredKeys;
}

/**
 * One canonical file: its store-relative path, who owns its content, how its seed is rendered, and the one layout to
 * which it belongs, when it does not belong to both.
 */
export interface CanonicalFile {
  path: string;
  ownership: CanonicalFileOwnership;
  render: (input: SeedInput) => string;
  layout?: StoreLayout;
}

/** The canonical directories of each layout. */
export const CANONICAL_DIRECTORIES: Readonly<Record<StoreLayout, readonly string[]>> = {
  legacy: [CONTENT_DIR, EVENTS_DIR, SOURCES_DIR],
  memex: [RECORDS_DIR, MEMEX_OBSERVATIONS_DIR, MEMEX_SOURCES_DIR],
};

/** The canonical files of both layouts; {@link selectCanonicalFiles} returns those of one. */
export const CANONICAL_FILES: readonly CanonicalFile[] = [
  { path: EDITORCONFIG_FILE, ownership: 'managed', render: renderEditorconfigSeed },
  { path: GITIGNORE_FILE, ownership: 'managed', render: renderGitignoreSeed },
  { path: CONFIG_FILE, ownership: 'seeded', render: renderConfigSeed },
  { path: ALIASES_FILE, ownership: 'seeded', render: renderAliasesSeed },
  { path: PRETTIER_CONFIG_FILE, ownership: 'managed', render: renderPrettierSeed, layout: 'legacy' },
  { path: PRETTIER_CONFIG_FILE, ownership: 'managed', render: renderMemexPrettierSeed, layout: 'memex' },
  { path: LEFTHOOK_FILE, ownership: 'managed', render: renderLefthookSeed },
  { path: CI_WORKFLOW_FILE, ownership: 'managed', render: renderCiWorkflowSeed },
  { path: PREFERENCES_FILE, ownership: 'seeded', render: renderPreferencesSeed },
  { path: CLAUDE_MEMORY_FILE, ownership: 'seeded', render: renderClaudeMemorySeed },
  { path: README_FILE, ownership: 'seeded', render: renderReadmeSeed },
  {
    path: SOURCES_GITATTRIBUTES_FILE,
    ownership: 'managed',
    render: renderSourcesGitattributesSeed,
    layout: 'legacy',
  },
  {
    path: MEMEX_SOURCES_GITATTRIBUTES_FILE,
    ownership: 'managed',
    render: renderSourcesGitattributesSeed,
    layout: 'memex',
  },
  ...SCHEMA_COPY_FILES.map((path): CanonicalFile => ({
    path,
    ownership: 'managed',
    render: () => readShippedSchema(path),
    layout: 'memex',
  })),
];

/** Returns the canonical files of a layout, in the order in which `scaffold` writes them. */
export function selectCanonicalFiles(layout: StoreLayout): readonly CanonicalFile[] {
  return CANONICAL_FILES.filter((file) => file.layout === undefined || file.layout === layout);
}

// region | Helpers

/**
 * Reads the shipped schema that a memex store keeps a copy of at `path`, so that the copy matches the package's
 * schema byte for byte.
 */
function readShippedSchema(path: string): string {
  return readFileSync(join(findPackageRoot(import.meta.url), 'schemas', 'v1', basename(path)), 'utf8');
}

// endregion | Helpers
