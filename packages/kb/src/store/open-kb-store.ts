import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { type FileSource, type MemexRecord, openStores } from '@williamthorsen/memex';

import { detectStoreLayout, type StoreLayout } from '../layout/detect-store-layout.ts';
import {
  ASSERTIONS_DIR,
  buildEventPath,
  buildSourcePath,
  CONTENT_DIR,
  EVENTS_DIR,
  SOURCES_DIR,
} from '../layout/index.ts';
import { readNoteContent } from '../note-io/read-note.ts';
import { isEnoent } from '../type-guards.ts';
import type { KbObservation, KbStoredAssertion, KbStoredSource, MapRecordResult } from './domain.ts';
import { mapLegacyAssertion, mapLegacyEvent, mapLegacySource } from './map-legacy.ts';
import { mapMemexAssertion, mapMemexObservation, mapMemexSource } from './map-memex.ts';

/** The records of one type that a reader found, and each record file that did not map onto the domain model. */
export interface KbReadResult<T> {
  records: T[];
  problems: KbReadProblem[];
}

/** A record file that did not map onto the domain model, with the errors that blocked it. */
export interface KbReadProblem {
  path: string;
  errors: string[];
}

/** Reads a store's records as the layout-independent domain model, whichever layout the store is in. */
export interface KbStoreReader {
  readonly root: string;
  readonly layout: StoreLayout;
  listObservations(): Promise<KbReadResult<KbObservation>>;
  listAssertions(): Promise<KbReadResult<KbStoredAssertion>>;
  listSources(): Promise<KbReadResult<KbStoredSource>>;
  /** Returns the observation whose id is the given ULID, or `undefined` when the store does not contain one. */
  getObservation(id: string): Promise<KbObservation | undefined>;
  /** Returns the source whose `external-id` is the given one, or `undefined` when the store does not contain one. */
  findSource(externalId: string): Promise<KbStoredSource | undefined>;
}

/**
 * Opens the store at `root` for reading. The store is in the memex layout when its root contains `store.yaml`, and
 * memex reads it; otherwise `kb`'s own parsers read its `content/` folders. `files` supplies the store's files in place
 * of the filesystem, which memex then opens read-only. Records are returned in ascending order of their store-relative
 * path. Throws when memex cannot open the store, such as for a malformed `store.yaml`.
 */
export async function openKbStore(input: { root: string; files?: FileSource }): Promise<KbStoreReader> {
  const { root, files } = input;
  const layout = await detectStoreLayout(root, files);
  return layout === 'memex' ? openMemexReader(root, files) : openLegacyReader(root, files);
}

// region | Helpers

/** Collects mapping results into records and problems, ordered by path. */
function collect<T extends { path: string }>(
  results: ReadonlyArray<{ path: string; result: MapRecordResult<T> }>,
): KbReadResult<T> {
  const records: T[] = [];
  const problems: KbReadProblem[] = [];
  for (const { path, result } of results) {
    if (result.ok) records.push(result.record);
    else problems.push({ path, errors: result.errors });
  }
  return { records: records.toSorted(compareByPath), problems: problems.toSorted(compareByPath) };
}

/** Compares two store-relative paths by code point, the order in which a reader returns records. */
function compareByPath(left: { path: string }, right: { path: string }): number {
  if (left.path < right.path) return -1;
  return left.path > right.path ? 1 : 0;
}

/** Creates a file source over the files under a legacy store's `content/` folder, relative to the store root. */
function createContentSource(root: string): Pick<FileSource, 'listFiles' | 'readFile'> {
  return {
    listFiles: async () => {
      try {
        const entries = await readdir(join(root, CONTENT_DIR), { recursive: true, withFileTypes: true });
        return entries
          .filter((entry) => entry.isFile())
          .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'));
      } catch (error) {
        if (isEnoent(error)) return [];
        throw error;
      }
    },
    readFile: (path) => readFile(join(root, path), 'utf8'),
  };
}

/** Reports whether `path` is a Markdown file directly inside `directory`. */
function isDirectChild(path: string, directory: string): boolean {
  return isMarkdownUnder(path, directory) && !path.slice(directory.length + 1).includes('/');
}

/** Reports whether `path` is a Markdown file anywhere under `directory`. */
function isMarkdownUnder(path: string, directory: string): boolean {
  return path.startsWith(`${directory}/`) && path.endsWith('.md');
}

/** Opens a reader over a store in the legacy layout. */
function openLegacyReader(root: string, files: FileSource | undefined): KbStoreReader {
  const source = files ?? createContentSource(root);

  async function readFiles<T extends { path: string }>(
    select: (path: string) => boolean,
    map: (fields: Record<string, unknown>, body: string, path: string) => MapRecordResult<T>,
  ): Promise<KbReadResult<T>> {
    const paths = (await source.listFiles()).filter(select);
    return collect(await Promise.all(paths.map(async (path) => ({ path, result: await readOne(path, map) }))));
  }

  async function readOne<T>(
    path: string,
    map: (fields: Record<string, unknown>, body: string, path: string) => MapRecordResult<T>,
  ): Promise<MapRecordResult<T>> {
    const note = readNoteContent(await source.readFile(path));
    return note.error === undefined ? map(note.fields, note.body, path) : { ok: false, errors: [note.error] };
  }

  async function readIfPresent<T>(
    path: string,
    map: (fields: Record<string, unknown>, body: string, path: string) => MapRecordResult<T>,
  ): Promise<T | undefined> {
    try {
      const result = await readOne(path, map);
      return result.ok ? result.record : undefined;
    } catch (error) {
      if (isEnoent(error)) return undefined;
      throw error;
    }
  }

  return {
    root,
    layout: 'legacy',
    listObservations: () => readFiles((path) => isDirectChild(path, EVENTS_DIR), mapLegacyEvent),
    listAssertions: () => readFiles((path) => isMarkdownUnder(path, ASSERTIONS_DIR), mapLegacyAssertion),
    listSources: () => readFiles((path) => isDirectChild(path, SOURCES_DIR), mapLegacySource),
    getObservation: async (id) => {
      const observation = await readIfPresent(buildEventPath(id), mapLegacyEvent);
      return observation?.id === id ? observation : undefined;
    },
    findSource: async (externalId) => {
      const found = await readIfPresent(buildSourcePath(externalId), mapLegacySource);
      return found?.externalId === externalId ? found : undefined;
    },
  };
}

/** Opens a reader over a store in the memex layout, reading the whole store once. */
async function openMemexReader(root: string, files: FileSource | undefined): Promise<KbStoreReader> {
  const stores = await openStores([files ?? root]);

  function listMapped<T extends { path: string }>(
    recordType: string,
    map: (record: MemexRecord) => MapRecordResult<T>,
    kind?: string,
  ): KbReadResult<T> {
    const records = stores.list({ recordType, ...(kind !== undefined && { kind }) });
    return collect(records.map((record) => ({ path: record.path, result: map(record) })));
  }

  return {
    root,
    layout: 'memex',
    listObservations: () => Promise.resolve(listMapped('observation', mapMemexObservation)),
    listAssertions: () => Promise.resolve(listMapped('assertion', mapMemexAssertion)),
    listSources: () => Promise.resolve(listMapped('document', mapMemexSource, 'source')),
    getObservation: (id) => {
      const record = stores.get(id);
      const result = record === undefined ? undefined : mapMemexObservation(record);
      return Promise.resolve(result?.ok === true ? result.record : undefined);
    },
    findSource: (externalId) => {
      const found = listMapped('document', mapMemexSource, 'source').records.find(
        (source) => source.externalId === externalId,
      );
      return Promise.resolve(found);
    },
  };
}

// endregion | Helpers
