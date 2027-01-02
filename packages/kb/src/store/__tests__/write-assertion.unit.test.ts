import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import type { KbStoredAssertion } from '../domain.ts';
import { openKbStore } from '../open-kb-store.ts';
import { createAssertion, type NewAssertion, supersedeAssertion, updateAssertion } from '../write-assertion.ts';

const LAYOUTS = ['legacy', 'memex'] as const;
type Layout = (typeof LAYOUTS)[number];

const EXISTING_PATHS: Record<Layout, string> = {
  legacy: 'content/assertions/tooling/Prettier reflows Markdown tables.md',
  memex: 'records/assertions/tooling/prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5.md',
};

const EXPECTED_NEW_PATHS: Record<Layout, RegExp> = {
  legacy: /^content\/assertions\/tooling\/lists\/Prettier keeps list markers\.md$/,
  memex: /^records\/assertions\/tooling\/lists\/prettier-keeps-list-markers--[0-9A-HJKMNP-TV-Z]{26}\.md$/,
};

const NEW_ASSERTION: NewAssertion = {
  title: 'Prettier keeps list markers',
  createdAt: '2026-12-03',
  updatedAt: '2026-12-03',
  tags: ['formatting'],
  addressedBy: [],
  extra: { diataxis: 'reference' },
  body: 'Prettier keeps the marker that a list uses.\n',
};

describe(createAssertion, () => {
  it.each(LAYOUTS)('writes an assertion in its folder that reads back with the same fields (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await createAssertion({ root, folder: 'tooling/lists', assertion: NEW_ASSERTION });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.path).toMatch(EXPECTED_NEW_PATHS[layout]);
    const read = await findAssertion(root, result.record.path);
    expect(read).toStrictEqual(result.record);
    expect(read).toMatchObject(NEW_ASSERTION);
  });

  it('refuses a title that its legacy folder already contains as exists', async () => {
    const root = await copyFixtureStore('legacy');
    const assertion = { ...NEW_ASSERTION, title: 'Prettier reflows Markdown tables' };

    const result = await createAssertion({ root, folder: 'tooling', assertion });

    expect(result).toMatchObject({ ok: false, reason: 'exists' });
  });

  it('writes a second memex assertion with a title that the folder already contains', async () => {
    const root = await copyFixtureStore('memex');
    const assertion = { ...NEW_ASSERTION, title: 'Prettier reflows Markdown tables' };

    const result = await createAssertion({ root, folder: 'tooling', assertion });

    expect(result.ok && result.record.path).not.toBe(EXISTING_PATHS.memex);
    expect((await (await openKbStore({ root })).listAssertions()).records).toHaveLength(3);
  });

  it.each(LAYOUTS)('refuses a folder outside the assertions root or one that repeats it (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    for (const folder of [
      '../events',
      'tooling//x',
      'assertions/tooling',
      'content/assertions/x',
      'records/assertions/x',
    ]) {
      expect(await createAssertion({ root, folder, assertion: NEW_ASSERTION })).toMatchObject({
        ok: false,
        reason: 'invalid',
      });
    }
  });

  it.each([
    ['legacy', 'a/b'],
    ['memex', '!!!'],
  ] as const)('refuses a title that cannot name the file (%s)', async (layout, title) => {
    const root = await copyFixtureStore(layout);

    const result = await createAssertion({ root, folder: null, assertion: { ...NEW_ASSERTION, title } });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it.each(LAYOUTS)('refuses an assertion that kb does not accept (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await createAssertion({ root, folder: null, assertion: { ...NEW_ASSERTION, updatedAt: 'later' } });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe(updateAssertion, () => {
  it.each(LAYOUTS)('changes the named fields, keeps the rest, and keeps the file name (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const path = EXISTING_PATHS[layout];
    const before = await findAssertion(root, path);

    const result = await updateAssertion({
      root,
      path,
      changes: { title: 'Prettier aligns Markdown tables', updatedAt: '2026-12-05', verifiedAt: undefined },
    });

    const after = await findAssertion(root, path);
    expect(result).toStrictEqual({ ok: true, record: after });
    const { verifiedAt: _verifiedAt, ...unverified } = before ?? {};
    expect(after).toStrictEqual({ ...unverified, title: 'Prettier aligns Markdown tables', updatedAt: '2026-12-05' });
  });

  it('rewrites only the changed line of a memex record', async () => {
    const root = await copyFixtureStore('memex');
    const file = join(root, EXISTING_PATHS.memex);
    const before = await readFile(file, 'utf8');

    await updateAssertion({ root, path: EXISTING_PATHS.memex, changes: { updatedAt: '2026-12-05' } });

    expect(await readFile(file, 'utf8')).toBe(before.replace('updated-at: 2026-12-01', 'updated-at: 2026-12-05'));
  });

  it.each(LAYOUTS)('reports a path that is not an assertion of the store as not-found (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await updateAssertion({ root, path: `${EXISTING_PATHS[layout]}x`, changes: { title: 'x' } });

    expect(result).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe(supersedeAssertion, () => {
  it('links the legacy notes by their store-relative paths', async () => {
    const root = await copyFixtureStore('legacy');
    const path = EXISTING_PATHS.legacy;

    const result = await supersedeAssertion({ root, path, folder: 'tooling', assertion: NEW_ASSERTION });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const newPath = 'content/assertions/tooling/Prettier keeps list markers.md';
    expect(await findAssertion(root, newPath)).toMatchObject({ supersedes: path });
    expect((await findAssertion(root, path))?.extra).toMatchObject({ 'superseded-by': newPath });
    expect(result.record.old).toStrictEqual(await findAssertion(root, path));
  });

  it('points the new memex record at the old one and leaves the old file as it was', async () => {
    const root = await copyFixtureStore('memex');
    const path = EXISTING_PATHS.memex;
    const before = await readFile(join(root, path), 'utf8');

    const result = await supersedeAssertion({ root, path, folder: 'tooling', assertion: NEW_ASSERTION });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.new).toMatchObject({
      supersedes: 'prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5',
    });
    expect(await findAssertion(root, result.record.new.path)).toStrictEqual(result.record.new);
    expect(await readFile(join(root, path), 'utf8')).toBe(before);
  });

  it.each(LAYOUTS)('reports an old path that the store does not contain as not-found (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await supersedeAssertion({
      root,
      path: `${EXISTING_PATHS[layout]}x`,
      folder: null,
      assertion: NEW_ASSERTION,
    });

    expect(result).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('the assertion writers, on a store that requires a higher writer level', () => {
  it.each(LAYOUTS)('refuse as outdated and leave the store unchanged (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    await requireHigherWriterLevel(root);
    const before = await readDirectoryFiles(root);
    const path = EXISTING_PATHS[layout];

    const results = [
      await createAssertion({ root, folder: 'tooling', assertion: NEW_ASSERTION }),
      await supersedeAssertion({ root, path, folder: 'tooling', assertion: NEW_ASSERTION }),
      await updateAssertion({ root, path, changes: { title: 'x' } }),
    ];

    for (const result of results) expect(result).toMatchObject({ ok: false, reason: 'outdated' });
    expect(await readDirectoryFiles(root)).toStrictEqual(before);
  });
});

// region | Helpers

/** Reads the assertion at a store-relative path back through the store reader. */
async function findAssertion(root: string, path: string): Promise<KbStoredAssertion | undefined> {
  const { records } = await (await openKbStore({ root })).listAssertions();
  return records.find((record) => record.path === path);
}

// endregion | Helpers
