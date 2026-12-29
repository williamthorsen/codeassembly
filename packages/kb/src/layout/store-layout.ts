import { createHash } from 'node:crypto';
import { join } from 'node:path';

// The store's on-disk layout: where a knowledge base keeps its metadata and its content.
//
// Every constant here is a store-relative posix path. That single representation serves both filesystem callers and
// git callers: `join` rewrites forward slashes to the platform separator, while a git object spec
// (`<rev>:<path>`) requires posix separators on every platform.

/** The store's metadata directory. Its presence marks a directory as a KB root. */
export const KB_DIR = '.kb';

/** The directory containing the store's notes. */
export const CONTENT_DIR = 'content';

/** The memex layout's root of every record, which memex names `records/`. */
export const RECORDS_DIR = 'records';

/**
 * The `content/` subdirectory containing assertion records. Named on its own because a caller may need to recognize
 * the segment, not just the path.
 */
export const ASSERTIONS_SEGMENT = 'assertions';

export const ALIASES_FILE = `${KB_DIR}/tag-aliases.yaml`;

export const ASSERTIONS_DIR = `${CONTENT_DIR}/${ASSERTIONS_SEGMENT}`;

/** The agent-harness memory file, which imports the project guidance. Located where Claude Code discovers it. */
export const CLAUDE_MEMORY_FILE = '.claude/CLAUDE.md';

/** The CI workflow, which calls the workflow that every store shares. Located where GitHub discovers workflows. */
export const CI_WORKFLOW_FILE = '.github/workflows/code-quality.yaml';

/** The check configuration. */
export const CONFIG_FILE = `${KB_DIR}/config.yaml`;

/** The editor and formatter settings. Located at the store root, where every tool that reads it looks. */
export const EDITORCONFIG_FILE = '.editorconfig';

export const EVENTS_DIR = `${CONTENT_DIR}/events`;

/** The paths that the store's repository leaves untracked. Located at the store root, the scope of its entries. */
export const GITIGNORE_FILE = '.gitignore';

/** The git-hook configuration, which loads the hooks that every store shares. Located where lefthook discovers it. */
export const LEFTHOOK_FILE = 'lefthook.yml';

// The folders under `records/` that a memex store's `store.yaml` declares for `kb`'s record types. memex takes a
// record's folder relative to `records/`, so a writer passes these names rather than the `*_DIR` paths.

export const MEMEX_ASSERTIONS_FOLDER = 'assertions';

export const MEMEX_OBSERVATIONS_FOLDER = 'observations';

export const MEMEX_SOURCES_FOLDER = 'sources';

export const MEMEX_ASSERTIONS_DIR = `${RECORDS_DIR}/${MEMEX_ASSERTIONS_FOLDER}`;

export const MEMEX_OBSERVATIONS_DIR = `${RECORDS_DIR}/${MEMEX_OBSERVATIONS_FOLDER}`;

export const MEMEX_SOURCES_DIR = `${RECORDS_DIR}/${MEMEX_SOURCES_FOLDER}`;

/** The git attributes of a memex store's sources directory, placed as {@link SOURCES_GITATTRIBUTES_FILE} is. */
export const MEMEX_SOURCES_GITATTRIBUTES_FILE = `${MEMEX_SOURCES_DIR}/.gitattributes`;

/** The agent-skill preferences, which name the project. Located where the agent skills look for it. */
export const PREFERENCES_FILE = '.agents/preferences.yaml';

/**
 * The formatting configuration. Located at the store root rather than under `.kb/`, because Prettier discovers it
 * there.
 */
export const PRETTIER_CONFIG_FILE = '.prettierrc.yaml';

/** The store's description for a reader of its repository. */
export const README_FILE = 'README.md';

/** The directory of a memex store's schema copies, which its `store.yaml` names for each `kb` record type. */
export const SCHEMAS_DIR = 'schemas';

/** A memex store's copy of the shipped assertion overlay. */
export const ASSERTION_SCHEMA_COPY_FILE = `${SCHEMAS_DIR}/assertion.overlay.schema.json`;

/** A memex store's copy of the shipped observation schema. */
export const OBSERVATION_SCHEMA_COPY_FILE = `${SCHEMAS_DIR}/observation.schema.json`;

/** A memex store's copy of the shipped source overlay. */
export const SOURCE_SCHEMA_COPY_FILE = `${SCHEMAS_DIR}/source.overlay.schema.json`;

/** The store's copies of the shipped schemas, each named as the package ships it under `schemas/v1/`. */
export const SCHEMA_COPY_FILES: readonly string[] = [
  ASSERTION_SCHEMA_COPY_FILE,
  OBSERVATION_SCHEMA_COPY_FILE,
  SOURCE_SCHEMA_COPY_FILE,
];

/** The directory containing source records, the verbatim external documents that notes cite. */
export const SOURCES_DIR = `${CONTENT_DIR}/sources`;

/**
 * The git attributes of the sources directory. Located inside it, where git applies them to its files alone and ahead
 * of any attribute that the store root declares.
 */
export const SOURCES_GITATTRIBUTES_FILE = `${SOURCES_DIR}/.gitattributes`;

/**
 * The memex manifest. A store root that contains it is in the memex layout; `.kb/` still marks the root and keeps
 * `kb`'s own configuration, because the manifest rejects keys that the memex format does not define.
 */
export const STORE_MANIFEST_FILE = 'store.yaml';

/** The declared assertion taxonomy. */
export const TAXONOMY_FILE = `${KB_DIR}/taxonomy.yaml`;

/**
 * Builds an event record's store-relative path. Posix-separated, so it serves as the path half of a git object spec
 * (`@{upstream}:content/events/<id>.md`) as well as an argument to `join`.
 */
export function buildEventPath(id: string): string {
  return `${EVENTS_DIR}/${id}.md`;
}

/**
 * Builds a source record's store-relative path from its external identifier. Posix-separated, like
 * {@link buildEventPath}.
 */
export function buildSourcePath(externalId: string): string {
  return `${SOURCES_DIR}/${deriveSourceBasename(externalId)}.md`;
}

/**
 * Derives a source record's basename from its external identifier: `source-` and the first 24 hex digits of the
 * identifier's SHA-256. An identifier such as an email `Message-ID` is not safe as a file name, and the derivation lets
 * a lookup read one path rather than scan the store.
 */
export function deriveSourceBasename(externalId: string): string {
  const hash = createHash('sha256').update(externalId, 'utf8').digest('hex');
  return `source-${hash.slice(0, SOURCE_HASH_LENGTH)}`;
}

/** Resolves the absolute path of a store's assertions directory. */
export function resolveAssertionsDir(storePath: string): string {
  return join(storePath, ASSERTIONS_DIR);
}

/** Resolves an event record's absolute path within a store. */
export function resolveEventPath(input: { storePath: string; id: string }): string {
  return join(input.storePath, buildEventPath(input.id));
}

/** Resolves the absolute path of a store's events directory. */
export function resolveEventsDir(storePath: string): string {
  return join(storePath, EVENTS_DIR);
}

/** Resolves the absolute path of a store's metadata directory. */
export function resolveKbDir(storePath: string): string {
  return join(storePath, KB_DIR);
}

/** Resolves the absolute path of a store's sources directory. */
export function resolveSourcesDir(storePath: string): string {
  return join(storePath, SOURCES_DIR);
}

// region | Helpers

/** The number of hex digits of the identifier's hash in a source basename: 96 bits. */
const SOURCE_HASH_LENGTH = 24;

// endregion | Helpers
