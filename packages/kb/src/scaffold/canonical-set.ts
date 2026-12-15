import type { KbDeclaredKeys } from '../config/config-schema.ts';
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
  PREFERENCES_FILE,
  PRETTIER_CONFIG_FILE,
  README_FILE,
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
  renderPreferencesSeed,
  renderPrettierSeed,
  renderReadmeSeed,
  renderSourcesGitattributesSeed,
} from './render-seeds.ts';

// The canonical set: what a store contains regardless of when it was created. `kb create`, `kb scaffold`, and the kb
// readyup kit all read it from here, so a file added to the list is written by both commands and checked by the kit.
//
// `.kb/taxonomy.yaml` is not canonical: `kb taxonomy init` derives its content from a store's notes rather than
// writing a fixed template. Nor is `content/assertions/`: `kb-add` creates its target folder on demand.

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

/** One canonical file: its store-relative path, who owns its content, and how its seed is rendered. */
export interface CanonicalFile {
  path: string;
  ownership: CanonicalFileOwnership;
  render: (input: SeedInput) => string;
}

export const CANONICAL_DIRECTORIES: readonly string[] = [CONTENT_DIR, EVENTS_DIR, SOURCES_DIR];

export const CANONICAL_FILES: readonly CanonicalFile[] = [
  { path: EDITORCONFIG_FILE, ownership: 'managed', render: renderEditorconfigSeed },
  { path: GITIGNORE_FILE, ownership: 'managed', render: renderGitignoreSeed },
  { path: CONFIG_FILE, ownership: 'seeded', render: renderConfigSeed },
  { path: ALIASES_FILE, ownership: 'seeded', render: renderAliasesSeed },
  { path: PRETTIER_CONFIG_FILE, ownership: 'managed', render: renderPrettierSeed },
  { path: LEFTHOOK_FILE, ownership: 'managed', render: renderLefthookSeed },
  { path: CI_WORKFLOW_FILE, ownership: 'managed', render: renderCiWorkflowSeed },
  { path: PREFERENCES_FILE, ownership: 'seeded', render: renderPreferencesSeed },
  { path: CLAUDE_MEMORY_FILE, ownership: 'seeded', render: renderClaudeMemorySeed },
  { path: README_FILE, ownership: 'seeded', render: renderReadmeSeed },
  { path: SOURCES_GITATTRIBUTES_FILE, ownership: 'managed', render: renderSourcesGitattributesSeed },
];
