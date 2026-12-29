import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { buildSourcePath } from '../../layout/index.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { writeFiles } from '../../test-utils/write-files.ts';
import { findSource } from '../find-source.ts';
import { writeSource } from '../write-source.ts';

const externalId = 'email:<abc@mail.example.com>';

describe(findSource, () => {
  it('reports a document that the store does not contain as absent', async () => {
    const storePath = await makeTempDir('kb-find-source-');
    expect(await findSource({ storePath, externalId })).toEqual({ status: 'absent' });
  });

  it('reports a written document as present, with its record and citation link', async () => {
    const storePath = await makeTempDir('kb-find-source-');
    const written = await writeSource({
      storePath,
      source: { externalId, date: '2026-12-01', author: 'a@example.com', recipients: [], document: 'Body\n' },
    });

    const found = await findSource({ storePath, externalId });

    expect(found.status).toBe('present');
    if (found.status !== 'present') return;
    expect(found.path).toBe(written.path);
    expect(found.link).toBe(written.link);
    expect(found.record.document).toBe('Body\n');
  });

  it('throws when the file at the derived path stores another identifier', async () => {
    const storePath = await makeTempDir('kb-find-source-');
    await writeFiles(storePath, {
      [buildSourcePath(externalId)]:
        `---\nrecordType: source\nexternal-id: email:<other@example.com>\ndate: 2026-12-01\nauthor: a\nrecipients: []\ndigest: sha256:${'0'.repeat(64)}\n---\n\n`,
    });

    await expect(findSource({ storePath, externalId })).rejects.toThrow(/stores the external identifier/);
  });

  it('throws when the file at the derived path is not a valid source record', async () => {
    const storePath = await makeTempDir('kb-find-source-');
    await writeFiles(storePath, { [buildSourcePath(externalId)]: 'no frontmatter' });

    await expect(findSource({ storePath, externalId })).rejects.toThrow(/is not a valid source record/);
  });
});

describe('findSource in the memex layout', () => {
  const memexPath = 'records/sources/re-formatting--01M8QEDC0034P4T5WX0E11ZPGJ.md';

  it('finds the record that names the identifier, with the link that cites it', async () => {
    const storePath = await copyFixtureStore('memex');

    const found = await findSource({ storePath, externalId });

    expect(found).toMatchObject({
      status: 'present',
      path: join(storePath, memexPath),
      relativePath: memexPath,
      link: '[[re-formatting--01M8QEDC0034P4T5WX0E11ZPGJ]]',
      record: { recordType: 'source', externalId, title: 'Re: formatting', author: 'Jane Doe' },
    });
    expect(found.status === 'present' && found.record.document).toBe(
      'Dear all,\n\nThe formatter now reflows tables.\n',
    );
  });

  it('reports an identifier that no record names as absent', async () => {
    const storePath = await copyFixtureStore('memex');

    expect(await findSource({ storePath, externalId: 'email:<other@mail.example.com>' })).toEqual({ status: 'absent' });
  });

  it('throws when two records name the identifier', async () => {
    const storePath = await copyFixtureStore('memex');
    await copyFile(join(storePath, memexPath), join(storePath, 'records/sources/copy--01M8QEDC0034P4T5WX0E11ZPGK.md'));

    await expect(findSource({ storePath, externalId })).rejects.toThrow('both store');
  });

  it('throws when a record that names the identifier is not a valid source record', async () => {
    const storePath = await copyFixtureStore('memex');
    const path = join(storePath, memexPath);
    await writeFile(path, (await readFile(path, 'utf8')).replace(/^digest: .*$/m, 'digest: nope'));

    await expect(findSource({ storePath, externalId })).rejects.toThrow('is not a valid source record');
  });
});
