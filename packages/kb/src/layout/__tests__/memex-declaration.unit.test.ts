import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { StoreManifest } from '@williamthorsen/memex';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { findDeclarationDefects, KB_MEMEX_RECORD_TYPES, KB_MEMEX_SIDECARS } from '../memex-declaration.ts';

const MANIFEST: StoreManifest = {
  'spec-version': 1,
  id: 'declaration-test',
  title: 'Declaration test',
  scope: 'Records that the declaration tests read.',
  visibility: 'private',
  sidecars: KB_MEMEX_SIDECARS,
  'record-types': KB_MEMEX_RECORD_TYPES,
};

describe(findDeclarationDefects, () => {
  it('reports nothing for the memex fixture store', async () => {
    const fixturePath = join(import.meta.dirname, '../../store/__tests__/fixtures/memex/store.yaml');
    const manifest: unknown = parse(await readFile(fixturePath, 'utf8'));

    expect(isManifest(manifest) && findDeclarationDefects(manifest)).toStrictEqual([]);
  });

  it("accepts a store's own record types, kinds, and sidecars", () => {
    const manifest: StoreManifest = {
      ...MANIFEST,
      sidecars: ['notes/*.md', ...KB_MEMEX_SIDECARS],
      'record-types': {
        ...KB_MEMEX_RECORD_TYPES,
        entity: {},
        document: { kinds: { ...KB_MEMEX_RECORD_TYPES['document']?.kinds, memo: { directory: 'memos' } } },
      },
    };

    expect(findDeclarationDefects(manifest)).toStrictEqual([]);
  });

  it('reports each entry of the declaration once when `record-types` lacks all of them', () => {
    const defects = findDeclarationDefects({ ...MANIFEST, sidecars: [], 'record-types': { entity: {} } });

    expect(defects.map((defect) => defect.entry)).toStrictEqual([
      'record-types.observation',
      'record-types.assertion',
      'record-types.document.kinds.source',
      'sidecars',
    ]);
  });

  it('reports an entry whose settings differ', () => {
    const { observation: _observation, ...rest } = KB_MEMEX_RECORD_TYPES;
    const defects = findDeclarationDefects({
      ...MANIFEST,
      'record-types': {
        ...rest,
        observation: { schema: 'schemas/observation.schema.json', directory: 'observations' },
      },
    });

    expect(defects).toStrictEqual([
      { entry: 'record-types.observation', message: expect.stringContaining('"has-slug":false') },
    ]);
  });
});

// region | Helpers

/** Reports whether a parsed `store.yaml` has the shape that the predicate reads. */
function isManifest(value: unknown): value is StoreManifest {
  return typeof value === 'object' && value !== null && 'record-types' in value;
}

// endregion | Helpers
