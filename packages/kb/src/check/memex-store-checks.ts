import { join } from 'node:path';

import type { MemexRecord, StoreSet } from '@williamthorsen/memex';

import { pathExists } from '../filesystem/exists.ts';
import {
  CONTENT_DIR,
  findDeclarationDefects,
  MEMEX_OBSERVATIONS_DIR,
  MEMEX_SOURCES_DIR,
  SCHEMA_COPY_FILES,
  STORE_MANIFEST_FILE,
} from '../layout/index.ts';
import { computeSourceDigest } from '../records/source.ts';
import { SHIPPED_SCHEMAS } from '../scaffold/shipped-schemas.ts';
import type { KbStoredSource } from '../store/domain.ts';
import { mapMemexSource } from '../store/map-memex.ts';
import { isEnoent } from '../type-guards.ts';
import type { Finding } from '../types.ts';

/** Reports whether a record is a source: a `document` of kind `source`. */
export function isSourceRecord(record: MemexRecord | undefined): boolean {
  return record?.fields['record-type'] === 'document' && record.fields['kind'] === 'source';
}

/**
 * Reports, as errors, what memex does not check in a `kb` store in the memex layout:
 *
 * - `store.content-folder`: a `content/` folder, which a writer that still uses the legacy layout creates.
 * - `store.declaration`: an entry of `kb`'s record-type declaration that `store.yaml` lacks or declares differently.
 * - `store.record-misplaced`: an observation or a source outside the folder in which `kb`'s writers put it.
 * - `store.schema-copy`: a copy of a shipped schema that is missing or differs from the one that `kb` ships.
 * - `sources.body-changed`: a source whose document no longer matches its `digest`.
 * - `sources.duplicate-external-id`: a source whose `external-id` another source of the store also has.
 */
export async function memexStoreFindings(input: { root: string; stores: StoreSet }): Promise<Finding[]> {
  const { root, stores } = input;
  const store = stores.loaded[0];
  if (store === undefined) return [];
  const records = stores.list();
  const sources = records.flatMap((record) => mapSource(record));

  return [
    ...(await contentFolderFindings(root)),
    ...findDeclarationDefects(store.manifest).map((defect) =>
      buildFinding({
        path: join(root, STORE_MANIFEST_FILE),
        scope: 'vault',
        rule: 'store.declaration',
        message: defect.message,
      }),
    ),
    ...records.flatMap((record) => misplacedFindings(root, record)),
    ...(await schemaCopyFindings(root, (path) => store.files.readFile(path))),
    ...sources
      .filter((source) => computeSourceDigest(source.document) !== source.digest)
      .map((source) =>
        buildFinding({
          path: join(root, source.path),
          rule: 'sources.body-changed',
          message: 'the document no longer matches its digest; a source record is immutable',
        }),
      ),
    ...duplicateExternalIdFindings(root, sources),
  ];
}

// region | Helpers

/** Builds an error-severity finding, note-scoped unless the scope says otherwise. */
function buildFinding(input: { path: string; rule: string; message: string; scope?: 'vault' }): Finding {
  return { ...input, severity: 'error' };
}

/** Reports a `content/` folder at the store root. */
async function contentFolderFindings(root: string): Promise<Finding[]> {
  const path = join(root, CONTENT_DIR);
  if (!(await pathExists(path))) return [];
  return [
    buildFinding({
      path,
      scope: 'vault',
      rule: 'store.content-folder',
      message:
        'a store in the memex layout keeps its records under records/; a writer that still uses the legacy layout wrote here',
    }),
  ];
}

/** Reports each source whose `external-id` another source also has, naming the others. */
function duplicateExternalIdFindings(root: string, sources: readonly KbStoredSource[]): Finding[] {
  const byExternalId = Map.groupBy(sources, (source) => source.externalId);
  return sources.flatMap((source) => {
    const others = (byExternalId.get(source.externalId) ?? []).filter((other) => other.path !== source.path);
    if (others.length === 0) return [];
    return [
      buildFinding({
        path: join(root, source.path),
        rule: 'sources.duplicate-external-id',
        message: `the external-id ${source.externalId} also identifies ${others.map((other) => other.path).join(', ')}`,
      }),
    ];
  });
}

/** Returns the folder in which `kb` keeps a record of its type, or `undefined` for a type that it does not place. */
function expectedFolder(record: MemexRecord): string | undefined {
  if (record.fields['record-type'] === 'observation') return MEMEX_OBSERVATIONS_DIR;
  if (isSourceRecord(record)) return MEMEX_SOURCES_DIR;
  return undefined;
}

/** Maps a record onto a source, returning none for a record that is not a valid source. */
function mapSource(record: MemexRecord): KbStoredSource[] {
  if (!isSourceRecord(record)) return [];
  const mapped = mapMemexSource(record);
  return mapped.ok ? [mapped.record] : [];
}

/** Reports an observation or a source outside its folder. */
function misplacedFindings(root: string, record: MemexRecord): Finding[] {
  const folder = expectedFolder(record);
  if (folder === undefined || record.path.startsWith(`${folder}/`)) return [];
  return [
    buildFinding({
      path: join(root, record.path),
      rule: 'store.record-misplaced',
      message: `kb's writers and lookups expect this record under ${folder}/`,
    }),
  ];
}

/** Reports each schema copy that is missing or whose text differs from the shipped schema. */
async function schemaCopyFindings(root: string, readFile: (path: string) => Promise<string>): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const path of SCHEMA_COPY_FILES) {
    const copy = await readIfPresent(readFile, path);
    if (copy === SHIPPED_SCHEMAS[path]) continue;
    const state = copy === undefined ? 'is missing' : 'differs from the one that kb ships';
    findings.push(
      buildFinding({
        path: join(root, path),
        scope: 'vault',
        rule: 'store.schema-copy',
        message: `the store's copy of ${path} ${state}; run "kb scaffold --force" to replace it`,
      }),
    );
  }
  return findings;
}

/** Reads a store file, returning `undefined` when it does not exist. */
async function readIfPresent(readFile: (path: string) => Promise<string>, path: string): Promise<string | undefined> {
  try {
    return await readFile(path);
  } catch (error) {
    if (isEnoent(error)) return undefined;
    throw error;
  }
}

// endregion | Helpers
