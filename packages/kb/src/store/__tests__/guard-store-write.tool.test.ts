import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { cloneFixture, commitAll, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeLegacyStoreRepo } from '../../test-utils/make-legacy-store-repo.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { createObservation, type NewObservation } from '../write-observation.ts';

const OBSERVATION: NewObservation = {
  id: '01M8Z0000000000000000000AB',
  createdAt: '2026-12-03T09:30:00Z',
  title: 'A new observation',
  session: 'session-9',
  cwd: '~/repos/example',
  tags: ['writing'],
  addressedBy: [],
  extra: {},
  body: 'What happened.\n',
};

describe('a legacy write into a clone whose upstream is converted', () => {
  it('is refused once a fetch has brought the converted upstream, and writes nothing', async () => {
    const store = await convertUpstream();
    runGitInFixture(store, 'fetch', '--quiet');
    const before = await readDirectoryFiles(store);

    const result = await createObservation({ root: store, observation: OBSERVATION });

    expect(result).toMatchObject({ ok: false, reason: 'outdated' });
    expect(result.ok ? [] : result.errors).toEqual([expect.stringContaining('git pull')]);
    expect(await readDirectoryFiles(store)).toStrictEqual(before);
  });

  it('proceeds while the remote-tracking ref predates the conversion, because the guard does not fetch', async () => {
    const store = await convertUpstream();

    const result = await createObservation({ root: store, observation: OBSERVATION });

    expect(result.ok).toBe(true);
  });
});

// region | Helpers

/** Creates a legacy store repository and converts its upstream from another clone, without fetching into the store. */
async function convertUpstream(): Promise<string> {
  const { store, remote } = await makeLegacyStoreRepo();
  if (remote === undefined) throw new Error('the fixture repository has no upstream');
  const other = await cloneFixture(remote);
  await writeFile(join(other, 'store.yaml'), 'spec-version: 1\n', 'utf8');
  commitAll(other, 'Convert the store');
  runGitInFixture(other, 'push', '--quiet');
  return store;
}

// endregion | Helpers
