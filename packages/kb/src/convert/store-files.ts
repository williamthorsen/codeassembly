import type { FileSource, StoreManifest } from '@williamthorsen/memex';
import { isMap, isScalar, parseDocument, stringify } from 'yaml';

import type { KbDeclaredKeys } from '../config/config-schema.ts';
import { KB_MEMEX_RECORD_TYPES, KB_MEMEX_SIDECARS } from '../layout/memex-declaration.ts';
import { CONFIG_FILE, KB_DIR, RECORDS_DIR, STORE_MANIFEST_FILE } from '../layout/store-layout.ts';
import { selectCanonicalFiles } from '../scaffold/canonical-set.ts';
import { WRITER_LEVEL } from '../store/writer-level.ts';
import type { PathAssignment } from './assign-paths.ts';
import type { StoreInventory } from './inventory.ts';

/** The schema file of the legacy layout, which a memex store replaces with `store.yaml` and its schema copies. */
export const LEGACY_SCHEMA_FILE = `${KB_DIR}/schema.yaml`;

/**
 * Computes the store-level files of a converted store: `store.yaml`, with the store's identity, the `scope` and
 * `visibility` that `.kb/config.yaml` declared, a sidecar pattern for every file under `records/` that is not a record,
 * and `kb`'s record types; `.kb/config.yaml` without those two keys, with its comments kept, and with a
 * `min-writer-level` of this release's {@link WRITER_LEVEL}, so that an older writer refuses the store; and the memex
 * layout's
 * canonical files. A managed file is written whenever its content after the moves differs from its seed, as
 * `kb scaffold --force` does, and a seeded file only when it is absent. `.kb/schema.yaml` is deleted.
 */
export async function buildStoreFiles(input: {
  files: FileSource;
  inventory: StoreInventory;
  assignment: PathAssignment;
  id: string;
  title: string;
}): Promise<{ writes: Map<string, string>; deletions: string[] }> {
  const { files, inventory, assignment } = input;
  const writes = new Map<string, string>();
  const readAfterMoves = createMovedReader(files, inventory, assignment);

  const manifest: StoreManifest = {
    'spec-version': 1,
    id: input.id,
    title: input.title,
    scope: inventory.scope ?? '',
    visibility: inventory.visibility,
    sidecars: buildSidecars(assignment),
    'record-types': KB_MEMEX_RECORD_TYPES,
  };
  writes.set(STORE_MANIFEST_FILE, stringify(manifest));

  writes.set(CONFIG_FILE, rewriteConfig(inventory.configText));

  const seedInput = { name: input.id, declaration: readDeclaration(inventory.configText) };
  for (const file of selectCanonicalFiles('memex')) {
    if (file.path === CONFIG_FILE) continue;
    const current = await readAfterMoves(file.path);
    if (file.ownership === 'seeded' && current !== undefined) continue;
    const seed = file.render(seedInput);
    if (current !== seed) writes.set(file.path, seed);
  }

  const deletions = inventory.files.includes(LEGACY_SCHEMA_FILE) ? [LEGACY_SCHEMA_FILE] : [];
  return { writes, deletions };
}

/**
 * Returns the sidecar patterns, relative to `records/`, that cover every file under `records/` that is not a record:
 * `kb`'s own sidecars, then one `<folder>/**` pattern for each outermost folder without a record, and the exact path
 * of every other such file.
 */
export function buildSidecars(assignment: PathAssignment): string[] {
  const recordPaths = new Set(assignment.records.values().map((record) => record.newPath));
  const recordFolders = new Set([...recordPaths].flatMap((path) => listAncestors(stripRecordsDir(path))));
  const patterns = new Set<string>();
  for (const path of assignment.newPaths.values()) {
    if (recordPaths.has(path)) continue;
    const relative = stripRecordsDir(path);
    if (KB_MEMEX_SIDECARS.includes(relative)) continue;
    const folder = listAncestors(relative).find((ancestor) => !recordFolders.has(ancestor));
    patterns.add(folder === undefined ? relative : `${folder}/**`);
  }
  return [...KB_MEMEX_SIDECARS, ...[...patterns].toSorted()];
}

// region | Helpers

/** The key of `.kb/config.yaml` that declares the lowest writer level that may write to the store. */
const MIN_WRITER_LEVEL_KEY = 'min-writer-level';

/** The keys of `.kb/config.yaml` that move to `store.yaml`. */
const MOVED_CONFIG_KEYS = ['scope', 'visibility'];

/**
 * Returns a reader of a store-relative path as it reads after the moves: the content of the file moved there, or of
 * the file that the moves leave in place, or `undefined` for a path that does not hold a file.
 */
function createMovedReader(
  files: FileSource,
  inventory: StoreInventory,
  assignment: PathAssignment,
): (path: string) => Promise<string | undefined> {
  const sourceOf = new Map(assignment.moves.map((move) => [move.to, move.from]));
  const movedAway = new Set(assignment.moves.map((move) => move.from));
  const present = new Set(inventory.files);
  return async (path) => {
    const source = sourceOf.get(path) ?? (present.has(path) && !movedAway.has(path) ? path : undefined);
    return source === undefined ? undefined : files.readFile(source);
  };
}

/** Returns the folders that contain a slash-separated path, outermost first: `a/b/c.md` yields `a` and `a/b`. */
function listAncestors(path: string): string[] {
  const segments = path.split('/').slice(0, -1);
  return segments.map((_segment, index) => segments.slice(0, index + 1).join('/'));
}

/** Reads the keys of `.kb/config.yaml` that the seeds may draw on. */
function readDeclaration(configText: string | undefined): KbDeclaredKeys {
  if (configText === undefined) return {};
  const values: unknown = parseDocument(configText).toJS();
  if (typeof values !== 'object' || values === null) return {};
  const declared: KbDeclaredKeys = {};
  for (const [key, value] of Object.entries(values)) {
    if (typeof value !== 'string') continue;
    if (key === 'scope' || key === 'repo') declared[key] = value;
    if (key === 'kind' && (value === 'domain' || value === 'project')) declared.kind = value;
  }
  return declared;
}

/**
 * Removes `scope` and `visibility` from the text of `.kb/config.yaml`, keeping its other keys and its comments. A
 * comment above a removed key moves to the key that follows it, or to the end of the file when none does.
 */
function removeConfigKeys(text: string): string {
  const document = parseDocument(text);
  const map = document.contents;
  if (!isMap(map)) return text;
  for (const key of MOVED_CONFIG_KEYS) {
    const index = map.items.findIndex((pair) => isScalar(pair.key) && pair.key.value === key);
    const removed = map.items[index];
    if (removed === undefined) continue;
    const comment = isScalar(removed.key) ? removed.key.commentBefore : undefined;
    map.items.splice(index, 1);
    if (comment === undefined || comment === null) continue;
    const next = map.items[index]?.key;
    if (isScalar(next)) next.commentBefore = next.commentBefore ? `${comment}\n${next.commentBefore}` : comment;
    else document.comment = document.comment ? `${comment}\n${document.comment}` : comment;
  }
  if (map.items.length > 0) return document.toString();
  const comment = document.comment ?? '';
  return comment === '' ? '' : `${comment.replaceAll(/^/gm, '#')}\n`;
}

/**
 * Returns the converted text of `.kb/config.yaml`: the keys that move to `store.yaml` removed, and `min-writer-level`
 * set to {@link WRITER_LEVEL}, replacing a value that the file declares or appended as its last key. A store without
 * the file gets one that declares that key alone.
 */
function rewriteConfig(text: string | undefined): string {
  const remaining = text === undefined ? '' : removeConfigKeys(text);
  const document = parseDocument(remaining);
  if (isMap(document.contents)) {
    document.set(MIN_WRITER_LEVEL_KEY, WRITER_LEVEL);
    return document.toString();
  }
  return `${remaining}${MIN_WRITER_LEVEL_KEY}: ${WRITER_LEVEL}\n`;
}

/** Returns a path under `records/` relative to that folder. */
function stripRecordsDir(path: string): string {
  return path.slice(RECORDS_DIR.length + 1);
}

// endregion | Helpers
