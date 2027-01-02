import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { deriveSourceBasename, SOURCES_DIR } from '../../layout/index.ts';
import { readNoteContent } from '../../note-io/read-note.ts';
import { computeSourceDigest, parseSource } from '../../records/source.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import { openKbStore } from '../../store/open-kb-store.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { type SourceInput, writeSource } from '../write-source.ts';

const source: SourceInput = {
  externalId: 'email:<abc@mail.example.com>',
  date: '2026-12-01T10:00:00Z',
  author: 'sender@example.com',
  recipients: ['one@example.com'],
  title: 'Terms',
  document: '\nDear all,\r\n\r\nThe terms are [[not a link]].\r\n',
};

describe(writeSource, () => {
  it('writes a record whose document reads back byte for byte under its derived path', async () => {
    const storePath = await makeTempDir('kb-write-source-');
    const result = await writeSource({ storePath, source });

    const basename = deriveSourceBasename(source.externalId);
    expect(result).toEqual({
      status: 'written',
      path: join(storePath, SOURCES_DIR, `${basename}.md`),
      relativePath: `${SOURCES_DIR}/${basename}.md`,
      link: `[[${basename}]]`,
    });
    const read = readNoteContent(await readFile(result.path, 'utf8'));
    const parsed = parseSource(read.fields, read.body);
    if (!parsed.ok) throw new Error(parsed.errors.join('; '));
    expect(parsed.record.document).toBe(source.document);
    expect(parsed.record.digest).toBe(computeSourceDigest(source.document));
  });

  it('refuses to overwrite an existing record and leaves its bytes unchanged', async () => {
    const storePath = await makeTempDir('kb-write-source-');
    const first = await writeSource({ storePath, source });
    const before = await readFile(first.path, 'utf8');

    const second = await writeSource({ storePath, source: { ...source, document: 'A different document.' } });

    expect(second.status).toBe('exists');
    expect(await readFile(first.path, 'utf8')).toBe(before);
  });

  it('yields one written and one exists for two concurrent writes, leaving no temp file', async () => {
    const storePath = await makeTempDir('kb-write-source-');
    const results = await Promise.all([writeSource({ storePath, source }), writeSource({ storePath, source })]);

    expect(results.map((result) => result.status).toSorted()).toEqual(['exists', 'written']);
    expect(await readdir(join(storePath, SOURCES_DIR))).toEqual([`${deriveSourceBasename(source.externalId)}.md`]);
  });

  it('treats any existing file at the derived path as an existing record', async () => {
    const storePath = await makeTempDir('kb-write-source-');
    const first = await writeSource({ storePath, source });
    await writeFile(first.path, 'hand-edited', 'utf8');

    const second = await writeSource({ storePath, source });

    expect(second.status).toBe('exists');
    expect(await readFile(first.path, 'utf8')).toBe('hand-edited');
  });

  it('throws on input that would not parse as a source record', async () => {
    const storePath = await makeTempDir('kb-write-source-');
    await expect(writeSource({ storePath, source: { ...source, date: '1 Dec 2026' } })).rejects.toThrow(
      /invalid source record.*date/,
    );
  });
});

describe('writeSource in the memex layout', () => {
  const memexSource: SourceInput = { ...source, date: '2026-12-01', document: '\nDear all,\r\n\r\nThe terms.\r\n' };

  it('writes a record that the store reader reads back with the same document and provenance', async () => {
    const storePath = await copyFixtureStore('memex');
    const input: SourceInput = { ...memexSource, externalId: 'email:<new@mail.example.com>', extra: { thread: 't-1' } };

    const result = await writeSource({ storePath, source: input });

    expect(result.status).toBe('written');
    expect(result.relativePath).toMatch(/^records\/sources\/terms--[0-9A-HJKMNP-TV-Z]{26}\.md$/);
    expect(result.link).toBe(`[[${result.relativePath.slice('records/sources/'.length, -'.md'.length)}]]`);
    expect(await (await openKbStore({ root: storePath })).findSource(input.externalId)).toMatchObject({
      path: result.relativePath,
      externalId: input.externalId,
      title: 'Terms',
      digest: computeSourceDigest(input.document),
      extra: { thread: 't-1' },
      document: input.document,
    });
  });

  it('reports a document that the store already contains as exists and writes nothing', async () => {
    const storePath = await copyFixtureStore('memex');
    const before = await readdir(join(storePath, 'records/sources'));

    const result = await writeSource({ storePath, source });

    expect(result).toMatchObject({
      status: 'exists',
      relativePath: `records/sources/${before.find((n) => n.endsWith('.md'))}`,
    });
    expect(await readdir(join(storePath, 'records/sources'))).toStrictEqual(before);
  });

  it('takes the external identifier as the title of a source without one', async () => {
    const storePath = await copyFixtureStore('memex');
    const { title: _title, ...untitled } = { ...memexSource, externalId: 'email:<untitled@mail.example.com>' };

    const result = await writeSource({ storePath, source: untitled });

    const read = await (await openKbStore({ root: storePath })).findSource(untitled.externalId);
    expect(read?.path).toBe(result.relativePath);
    expect(read?.title).toBe(untitled.externalId);
  });

  it('writes a source whose document contains text in double brackets, byte for byte', async () => {
    const storePath = await copyFixtureStore('memex');
    const bracketed = {
      ...memexSource,
      externalId: 'email:<bracketed@mail.example.com>',
      document: 'See [[not a link]].\r\n',
    };

    const result = await writeSource({ storePath, source: bracketed });

    const read = await (await openKbStore({ root: storePath })).findSource(bracketed.externalId);
    expect(read?.path).toBe(result.relativePath);
    expect(read?.document).toBe(bracketed.document);
  });

  it('writes a source whose document does not end with a newline, byte for byte', async () => {
    const storePath = await copyFixtureStore('memex');
    const unterminated = {
      ...memexSource,
      externalId: 'email:<unterminated@mail.example.com>',
      document: 'Dear all,\r\n\r\nThe terms.',
    };

    const result = await writeSource({ storePath, source: unterminated });

    const read = await (await openKbStore({ root: storePath })).findSource(unterminated.externalId);
    expect(read?.path).toBe(result.relativePath);
    expect(read?.document).toBe(unterminated.document);
  });
});

describe('writeSource, in a store that requires a higher writer level', () => {
  it.each(['legacy', 'memex'] as const)('throws a KbWriteGuardError and writes nothing (%s)', async (layout) => {
    const storePath = await copyFixtureStore(layout);
    await requireHigherWriterLevel(storePath);
    const before = await readDirectoryFiles(storePath);

    await expect(writeSource({ storePath, source })).rejects.toSatisfy(isKbWriteGuardError);
    expect(await readDirectoryFiles(storePath)).toStrictEqual(before);
  });
});
