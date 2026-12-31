import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readNoteContent } from '../../note-io/read-note.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import type { KbAssertionSource, KbStoredAssertion } from '../domain.ts';
import { openKbStore } from '../open-kb-store.ts';
import { createAssertion, type NewAssertion, supersedeAssertion, updateAssertion } from '../write-assertion.ts';

const LAYOUTS = ['legacy', 'memex'] as const;
type Layout = (typeof LAYOUTS)[number];

const EXISTING_PATHS: Record<Layout, string> = {
  legacy: 'content/assertions/tooling/Prettier reflows Markdown tables.md',
  memex: 'records/assertions/tooling/prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5.md',
};

/** A reference to each fixture store's source record, in its layout's form. */
const RECORD_REFERENCES: Record<Layout, string> = {
  legacy: '[[source-ad730fed3ecfb32e23026a55]]',
  memex: 're-formatting--01M8QEDC0034P4T5WX0E11ZPGJ',
};

const URL = 'https://prettier.io/docs/en/rationale.html';

const STORED_SOURCES: Record<Layout, unknown[]> = {
  legacy: [URL, RECORD_REFERENCES.legacy],
  memex: [{ url: URL }, RECORD_REFERENCES.memex],
};

const NEW_ASSERTION: NewAssertion = {
  title: 'Prettier keeps list markers',
  createdAt: '2026-12-03',
  updatedAt: '2026-12-03',
  tags: ['formatting'],
  addressedBy: [],
  extra: {},
  body: 'Prettier keeps the marker that a list uses.\n',
};

describe(createAssertion, () => {
  it.each(LAYOUTS)('writes URL and record-reference sources in the layout form (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const sources = buildSources(layout);

    const result = await createAssertion({ root, folder: 'tooling', assertion: { ...NEW_ASSERTION, sources } });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await readStoredSources(root, result.record.path)).toStrictEqual(STORED_SOURCES[layout]);
    const read = await findAssertion(root, result.record.path);
    expect(read).toStrictEqual(result.record);
    expect(read?.sources).toStrictEqual(sources);
    expect(read?.extra).not.toHaveProperty('sources');
  });

  it('refuses an external source that the legacy layout cannot hold', async () => {
    const root = await copyFixtureStore('legacy');
    const sources: KbAssertionSource[] = [{ kind: 'email-thread', ref: 'msg-1' }];

    const result = await createAssertion({ root, folder: 'tooling', assertion: { ...NEW_ASSERTION, sources } });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses a URL that the legacy layout would read back as a record reference', async () => {
    const root = await copyFixtureStore('legacy');
    const sources: KbAssertionSource[] = [{ url: 'mailto:a@b.example' }];

    const result = await createAssertion({ root, folder: 'tooling', assertion: { ...NEW_ASSERTION, sources } });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it('refuses a memex record reference that is not a stem, naming sources', async () => {
    const root = await copyFixtureStore('memex');
    const sources: KbAssertionSource[] = [{ record: RECORD_REFERENCES.legacy }];

    const result = await createAssertion({ root, folder: 'tooling', assertion: { ...NEW_ASSERTION, sources } });

    expect(result).toStrictEqual({
      ok: false,
      reason: 'invalid',
      errors: [`sources: the entry "${RECORD_REFERENCES.legacy}" is not a record reference (<slug>--<ulid>)`],
    });
  });

  it.each(LAYOUTS)('refuses sources passed in extra (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const assertion = { ...NEW_ASSERTION, extra: { sources: [URL] } };

    expect(await createAssertion({ root, folder: 'tooling', assertion })).toStrictEqual({
      ok: false,
      reason: 'invalid',
      errors: ['extra.sources: pass sources as the typed sources field'],
    });
  });
});

describe(supersedeAssertion, () => {
  it.each(LAYOUTS)('writes the replacement sources in the layout form (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const sources = buildSources(layout);

    const result = await supersedeAssertion({
      root,
      path: EXISTING_PATHS[layout],
      folder: 'tooling',
      assertion: { ...NEW_ASSERTION, sources },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.new.sources).toStrictEqual(sources);
    expect(await readStoredSources(root, result.record.new.path)).toStrictEqual(STORED_SOURCES[layout]);
  });

  it.each(LAYOUTS)('refuses sources passed in extra (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const assertion = { ...NEW_ASSERTION, extra: { sources: [URL] } };

    const result = await supersedeAssertion({ root, path: EXISTING_PATHS[layout], folder: 'tooling', assertion });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe(updateAssertion, () => {
  it.each(LAYOUTS)('sets sources in the layout form, then removes them (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const path = EXISTING_PATHS[layout];
    const sources = buildSources(layout);

    const set = await updateAssertion({ root, path, changes: { sources } });

    expect(set).toMatchObject({ ok: true, record: { sources } });
    expect(await readStoredSources(root, path)).toStrictEqual(STORED_SOURCES[layout]);

    const removed = await updateAssertion({ root, path, changes: { sources: undefined } });

    expect(removed.ok && removed.record).not.toHaveProperty('sources');
    expect(await readStoredSources(root, path)).toBeUndefined();
  });

  it.each(LAYOUTS)('refuses sources passed in extra (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await updateAssertion({ root, path: EXISTING_PATHS[layout], changes: { extra: { sources: [] } } });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

// region | Helpers

/** Builds a URL source and a reference to the fixture store's source record, in the layout's reference form. */
function buildSources(layout: Layout): KbAssertionSource[] {
  return [{ url: URL }, { record: RECORD_REFERENCES[layout] }];
}

/** Reads the assertion at a store-relative path back through the store reader. */
async function findAssertion(root: string, path: string): Promise<KbStoredAssertion | undefined> {
  const { records } = await (await openKbStore({ root })).listAssertions();
  return records.find((record) => record.path === path);
}

/** Reads the `sources` field of the file at a store-relative path as written. */
async function readStoredSources(root: string, path: string): Promise<unknown> {
  return readNoteContent(await readFile(join(root, path), 'utf8')).fields['sources'];
}

// endregion | Helpers
