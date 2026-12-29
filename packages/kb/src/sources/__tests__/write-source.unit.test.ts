import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { deriveSourceBasename, isKbLayoutError, SOURCES_DIR } from '../../layout/index.ts';
import { readNoteContent } from '../../note-io/read-note.ts';
import { computeSourceDigest, parseSource } from '../../records/source.ts';
import { makeMemexStore } from '../../test-utils/make-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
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
  it('refuses a store in the memex layout', async () => {
    const storePath = await makeMemexStore();

    await expect(writeSource({ storePath, source })).rejects.toSatisfy(isKbLayoutError);
  });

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
