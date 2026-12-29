import { isDeepStrictEqual } from 'node:util';

import type { RecordTypeSettings, StoreManifest } from '@williamthorsen/memex';

import {
  ASSERTION_SCHEMA_COPY_FILE,
  MEMEX_ASSERTIONS_FOLDER,
  MEMEX_OBSERVATIONS_FOLDER,
  MEMEX_SOURCES_FOLDER,
  OBSERVATION_SCHEMA_COPY_FILE,
  SOURCE_SCHEMA_COPY_FILE,
} from './store-layout.ts';

/**
 * The `record-types` entries that a memex store's `store.yaml` declares for `kb`'s records. An observation's file is
 * `<ulid>.md`, and a source's body is an external document whose links memex does not read.
 */
export const KB_MEMEX_RECORD_TYPES: Readonly<Record<string, RecordTypeSettings>> = {
  observation: { schema: OBSERVATION_SCHEMA_COPY_FILE, directory: MEMEX_OBSERVATIONS_FOLDER, 'has-slug': false },
  assertion: { schema: ASSERTION_SCHEMA_COPY_FILE, directory: MEMEX_ASSERTIONS_FOLDER },
  document: {
    kinds: { source: { schema: SOURCE_SCHEMA_COPY_FILE, directory: MEMEX_SOURCES_FOLDER, verbatim: true } },
  },
};

/**
 * The `sidecars` patterns, relative to `records/`, that a memex store's `store.yaml` declares for the files that `kb`
 * scaffolds there. memex reports an undeclared file under `records/` that it reads from the index or a commit.
 */
export const KB_MEMEX_SIDECARS: readonly string[] = [`${MEMEX_SOURCES_FOLDER}/.gitattributes`];

/**
 * The fields of an observation, under their memex names, that record where and when it was captured. `kb`'s writers
 * refuse a change to them, and `kb check` reports one made since a base commit.
 */
export const KB_MEMEX_OBSERVATION_PROVENANCE_FIELDS = [
  'id',
  'record-type',
  'created-at',
  'session',
  'cwd',
  'repo',
  'harness',
] as const;

/** An entry of `kb`'s declaration that a manifest lacks or declares differently. */
export interface DeclarationDefect {
  /** The entry, as a path into `store.yaml`, such as `record-types.document.kinds.source`. */
  entry: string;
  message: string;
}

/**
 * Reports each entry of {@link KB_MEMEX_RECORD_TYPES} and {@link KB_MEMEX_SIDECARS} that `manifest` lacks or declares
 * differently. The source kind is compared on its own, so a store may declare other kinds of `document`, and other
 * record types and sidecars of its own.
 */
export function findDeclarationDefects(manifest: StoreManifest): DeclarationDefect[] {
  const declared = manifest['record-types'];
  const defects: DeclarationDefect[] = [];

  for (const [recordType, expected] of Object.entries(KB_MEMEX_RECORD_TYPES)) {
    if (expected.kinds === undefined) {
      defects.push(...compareEntry(`record-types.${recordType}`, declared[recordType], expected));
      continue;
    }
    for (const [kind, expectedKind] of Object.entries(expected.kinds)) {
      const actualKind = declared[recordType]?.kinds?.[kind];
      defects.push(...compareEntry(`record-types.${recordType}.kinds.${kind}`, actualKind, expectedKind));
    }
  }

  const sidecars = manifest.sidecars ?? [];
  for (const pattern of KB_MEMEX_SIDECARS) {
    if (!sidecars.includes(pattern)) {
      defects.push({ entry: 'sidecars', message: `sidecars must include ${pattern}` });
    }
  }
  return defects;
}

// region | Helpers

/** Reports an entry that is absent or that differs from the expected settings. */
function compareEntry(entry: string, actual: unknown, expected: unknown): DeclarationDefect[] {
  if (actual === undefined)
    return [{ entry, message: `${entry} is not declared; declare ${JSON.stringify(expected)}` }];
  if (isDeepStrictEqual(actual, expected)) return [];
  return [{ entry, message: `${entry} is ${JSON.stringify(actual)}; declare ${JSON.stringify(expected)}` }];
}

// endregion | Helpers
