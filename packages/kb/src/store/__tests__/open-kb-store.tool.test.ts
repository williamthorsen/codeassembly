import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { initGitRepo, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { writeFiles } from '../../test-utils/write-files.ts';
import { openKbStore } from '../open-kb-store.ts';

describe(openKbStore, () => {
  it('reads a memex-layout store from its directory through git', async () => {
    const root = await makeTempDir('kb-memex-store-');
    await writeFiles(root, await readDirectoryFiles(join(import.meta.dirname, 'fixtures', 'memex')));
    // memex's directory source lists the files in the git index, so the copy must be staged.
    initGitRepo(root);
    runGitInFixture(root, 'add', '--all');

    const reader = await openKbStore({ root });

    expect(reader.layout).toBe('memex');
    expect((await reader.listObservations()).records).toHaveLength(2);
    expect((await reader.listAssertions()).records).toHaveLength(2);
    expect((await reader.findSource('email:<abc@mail.example.com>'))?.id).toBe('01M8QEDC0034P4T5WX0E11ZPGJ');
  });
});
