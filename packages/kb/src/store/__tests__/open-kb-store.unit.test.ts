import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { makeStore } from '../../test-utils/make-store.ts';
import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { type KbStoreReader, openKbStore } from '../open-kb-store.ts';

const FIXTURES = join(import.meta.dirname, 'fixtures');
const OBSERVATION_ID = '01M8RGR080DGXHVM439037BC3H';
const EXTERNAL_ID = 'email:<abc@mail.example.com>';

/** The fields that differ by design between the layouts, besides an assertion's or a source's id. */
const LAYOUT_FIELDS = new Set(['path', 'supersedes']);

describe(openKbStore, () => {
  it('detects the layout of each fixture', async () => {
    const [legacy, memex] = await openFixtures();

    expect(legacy.layout).toBe('legacy');
    expect(memex.layout).toBe('memex');
  });

  it('returns equal observations from the two layouts, ids included', async () => {
    const [legacy, memex] = await openFixtures();

    const fromLegacy = await legacy.listObservations();
    const fromMemex = await memex.listObservations();

    expect(fromLegacy.problems).toStrictEqual([]);
    expect(fromMemex.problems).toStrictEqual([]);
    expect(fromLegacy.records).toHaveLength(2);
    expect(fromLegacy.records.map(withoutLayoutFields)).toStrictEqual(fromMemex.records.map(withoutLayoutFields));
  });

  it('returns equal assertions from the two layouts, apart from their ids and references', async () => {
    const [legacy, memex] = await openFixtures();

    const fromLegacy = await legacy.listAssertions();
    const fromMemex = await memex.listAssertions();

    expect(fromLegacy.problems).toStrictEqual([]);
    expect(fromMemex.problems).toStrictEqual([]);
    expect(fromLegacy.records).toHaveLength(2);
    expect(fromLegacy.records.map(withoutLayoutFields)).toStrictEqual(fromMemex.records.map(withoutLayoutFields));
  });

  it('returns each reference as written in its layout', async () => {
    const [legacy, memex] = await openFixtures();

    const legacySupersedes = (await legacy.listAssertions()).records.map((record) => record.supersedes);
    const memexSupersedes = (await memex.listAssertions()).records.map((record) => record.supersedes);

    expect(legacySupersedes).toStrictEqual([undefined, '[[Prettier reflows Markdown tables]]']);
    expect(memexSupersedes).toStrictEqual([undefined, 'prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5']);
  });

  it('gives an assertion and a source an id in the memex layout alone', async () => {
    const [legacy, memex] = await openFixtures();

    expect((await legacy.listAssertions()).records.map((record) => record.id)).toStrictEqual([undefined, undefined]);
    expect((await memex.listAssertions()).records.map((record) => record.id)).toStrictEqual([
      '01M6A6FT00X189XMNG7FX7ZBA5',
      '01M7E81W00JYCG90XH7WVSFTQ8',
    ]);
    expect((await legacy.listSources()).records[0]?.id).toBeUndefined();
    expect((await memex.listSources()).records[0]?.id).toBe('01M8QEDC0034P4T5WX0E11ZPGJ');
  });

  it('returns equal sources from the two layouts', async () => {
    const [legacy, memex] = await openFixtures();

    const fromLegacy = await legacy.listSources();
    const fromMemex = await memex.listSources();

    expect(fromLegacy.records).toHaveLength(1);
    expect(fromLegacy.records.map(withoutLayoutFields)).toStrictEqual(fromMemex.records.map(withoutLayoutFields));
  });

  it.each(['legacy', 'memex'] as const)('gets an observation by its id in the %s layout', async (layout) => {
    const reader = await openFixture(layout);

    expect((await reader.getObservation(OBSERVATION_ID))?.title).toBe('The formatter reflowed a table');
    expect(await reader.getObservation('01M8RGR080DGXHVM439037BC3Z')).toBeUndefined();
  });

  it.each(['legacy', 'memex'] as const)('finds a source by its external id in the %s layout', async (layout) => {
    const reader = await openFixture(layout);

    expect((await reader.findSource(EXTERNAL_ID))?.author).toBe('Jane Doe');
    expect(await reader.findSource('email:<missing@mail.example.com>')).toBeUndefined();
  });

  it('reports a record that does not map, and returns the rest', async () => {
    const files = await readDirectoryFiles(join(FIXTURES, 'legacy'));
    files['content/events/01M8RGR080DGXHVM439037BC3J.md'] = '---\nrecordType: event\n---\n';
    const reader = await openKbStore({ root: '/legacy', files: createMemoryFileSource('/legacy', files) });

    const { records, problems } = await reader.listObservations();

    expect(records).toHaveLength(2);
    expect(problems).toStrictEqual([
      {
        path: 'content/events/01M8RGR080DGXHVM439037BC3J.md',
        errors: expect.arrayContaining(['missing required field: id']),
      },
    ]);
  });

  it('reads a legacy store from the filesystem, and an empty one as holding no records', async () => {
    const fromDisk = await openKbStore({ root: join(FIXTURES, 'legacy') });
    const empty = await openKbStore({ root: await makeStore({}) });

    expect((await fromDisk.listObservations()).records).toHaveLength(2);
    expect(await empty.listAssertions()).toStrictEqual({ records: [], problems: [] });
    expect(await empty.getObservation(OBSERVATION_ID)).toBeUndefined();
  });
});

// region | Helpers

/** Opens a fixture store over its files held in memory. */
async function openFixture(layout: 'legacy' | 'memex'): Promise<KbStoreReader> {
  const root = `/${layout}`;
  const files = await readDirectoryFiles(join(FIXTURES, layout));
  return openKbStore({ root, files: createMemoryFileSource(root, files) });
}

/** Opens both fixture stores, legacy first. */
async function openFixtures(): Promise<[KbStoreReader, KbStoreReader]> {
  return [await openFixture('legacy'), await openFixture('memex')];
}

/** Returns the fields of `record` that the layouts share: all but its path, its references, and an id that only memex assigns. */
function withoutLayoutFields(record: { recordType: string }): Record<string, unknown> {
  const keepsId = record.recordType === 'observation';
  return Object.fromEntries(
    Object.entries(record).filter(([name]) => !LAYOUT_FIELDS.has(name) && (keepsId || name !== 'id')),
  );
}

// endregion | Helpers
