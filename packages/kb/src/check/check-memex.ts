import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { type Finding as MemexFinding, type MemexRecord, openStores, type StoreSet } from '@williamthorsen/memex';
import { describeError } from '@williamthorsen/toolbelt.errors';

import type { KbConfig } from '../config/config-schema.ts';
import { KbLoaderError } from '../config/kb-loader-error.ts';
import { loadKbConfig, readDeclaredConfigKeys } from '../config/load-config.ts';
import {
  CONFIG_FILE,
  MEMEX_ASSERTIONS_DIR,
  resolveKbDir,
  STORE_MANIFEST_FILE,
  TAXONOMY_FILE,
} from '../layout/index.ts';
import { configFindings } from '../lints/config.ts';
import { pathsFindings } from '../lints/paths.ts';
import { tagAliasFindings } from '../lints/tag-alias.ts';
import { taxonomyFindings } from '../lints/taxonomy.ts';
import { readNoteContent } from '../note-io/read-note.ts';
import { loadAliases } from '../tags/load-aliases.ts';
import { loadTaxonomy } from '../taxonomy/load-taxonomy.ts';
import type { Finding, KbRoot } from '../types.ts';
import type { EnumeratedNote } from './enumerate.ts';

/**
 * Checks a store in the memex layout: memex validates the store alone, `kb`'s layout-neutral lints run over its
 * records. A reference into another store
 * does not resolve, because only this store is opened. `scope` and `visibility` come from `store.yaml`, and `targets`
 * and `exclude` do not select anything. A `store.yaml` that memex cannot read throws a `KbLoaderError`.
 */
export async function checkMemexStore(input: {
  kbRoot: string;
}): Promise<{ config: KbConfig; notes: EnumeratedNote[]; findings: Finding[] }> {
  const root = input.kbRoot;
  const kbRoot: KbRoot = { path: root, kbDir: resolveKbDir(root) };
  const stores = await openStore(root);
  const manifest = stores.loaded[0]?.manifest;
  if (manifest === undefined) throw new KbLoaderError(`${join(root, STORE_MANIFEST_FILE)}: the store did not open`);

  const [loadedConfig, declaredKeys, aliases, taxonomy] = await Promise.all([
    loadKbConfig({ kbRoot }),
    readDeclaredConfigKeys({ kbRoot }),
    loadAliases({ kbRoot }),
    loadTaxonomy({ kbRoot }),
  ]);
  // `kb`'s visibility does not distinguish a public store from a shared one; both are written to be publishable.
  const visibility = manifest.visibility === 'private' ? 'private' : 'shared';
  const config: KbConfig = { ...loadedConfig, scope: manifest.scope, visibility };

  const records = stores.list();
  const notes = await Promise.all(records.map((record) => readRecordNote(root, record)));
  const recordPaths = new Set(records.map((record) => record.path));
  const memexFindings = await stores.validate();

  const findings: Finding[] = [
    ...memexFindings.map((finding) => mapMemexFinding(root, finding, recordPaths)),
    ...taxonomyFindings({
      notes,
      taxonomy,
      config,
      taxonomyPath: join(root, TAXONOMY_FILE),
      assertionsDir: MEMEX_ASSERTIONS_DIR,
    }),
    ...configFindings({ config, configPath: join(root, CONFIG_FILE) }),
    ...targetsIgnoredFindings(declaredKeys, join(root, CONFIG_FILE)),
    ...notes.flatMap((note, index) => [
      ...tagAliasFindings(note, aliases),
      ...(isSourceRecord(records[index]) ? [] : pathsFindings(note)),
    ]),
  ];

  return { config, notes, findings };
}

/** Reports whether a record is a source: a `document` of kind `source`. */
export function isSourceRecord(record: MemexRecord | undefined): boolean {
  return record?.fields['record-type'] === 'document' && record.fields['kind'] === 'source';
}

// region | Helpers

/**
 * Maps a memex finding onto a `kb` finding under the `memex.` rule prefix. It concerns a note only when its file is a
 * record; a finding on any other file describes the store, so a selection of notes keeps it.
 */
function mapMemexFinding(root: string, finding: MemexFinding, recordPaths: ReadonlySet<string>): Finding {
  return {
    path: join(root, finding.path),
    scope: recordPaths.has(finding.path) ? 'note' : 'vault',
    rule: `memex.${finding.code}`,
    severity: finding.severity,
    message: finding.message,
  };
}

/** Opens the store alone, reporting a `store.yaml` that memex cannot read as a defect of that file. */
async function openStore(root: string): Promise<StoreSet> {
  try {
    return await openStores([root]);
  } catch (error) {
    throw new KbLoaderError(`${join(root, STORE_MANIFEST_FILE)}: ${describeError(error)}`, { cause: error });
  }
}

/** Reads a record's file into the note shape that the lints and the selection read. */
async function readRecordNote(root: string, record: MemexRecord): Promise<EnumeratedNote> {
  const path = join(root, record.path);
  const content = await readFile(path, 'utf8');
  const { fields, body, bodyStartLine, error } = readNoteContent(content);
  return {
    path,
    relativePath: record.path,
    fields,
    body,
    content,
    bodyStartLine,
    ...(error !== undefined && { error }),
  };
}

/** Warns when `.kb/config.yaml` declares `targets` or `exclude`, which do not apply to a store in the memex layout. */
function targetsIgnoredFindings(declaredKeys: ReadonlySet<string>, configPath: string): Finding[] {
  return ['targets', 'exclude']
    .filter((key) => declaredKeys.has(key))
    .map((key) => ({
      path: configPath,
      scope: 'vault',
      rule: 'config.targets-ignored',
      severity: 'warning',
      message: `\`${key}\` does not apply to a store in the memex layout, whose records are those under records/; remove it`,
    }));
}

// endregion | Helpers
