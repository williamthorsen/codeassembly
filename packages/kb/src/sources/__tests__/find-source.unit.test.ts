import { describe, expect, it } from 'vitest';

import { buildSourcePath } from '../../layout/index.ts';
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
