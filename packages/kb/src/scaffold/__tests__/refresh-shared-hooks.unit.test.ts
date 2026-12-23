import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { KbLefthook, LefthookAnswer } from '../../lefthook/lefthook.ts';
import { makeFakeGit } from '../../test-utils/make-fake-git.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { refreshSharedHooks } from '../refresh-shared-hooks.ts';

describe('refreshSharedHooks', () => {
  it('skips a store outside a git repository without running lefthook', () => {
    const lefthook = makeRecordingLefthook({ ok: true, output: '' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: makeFakeGit(), lefthook });

    expect(outcome).toEqual({ status: 'skipped', reason: 'the store is not in a git repository' });
    expect(lefthook.calls).toEqual([]);
  });

  it('skips a clone whose lefthook hooks are not installed without running lefthook', async () => {
    const commonDir = await makeTempDir('kb-refresh-git-');
    const lefthook = makeRecordingLefthook({ ok: true, output: '' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'skipped', reason: 'lefthook hooks are not installed in this clone' });
    expect(lefthook.calls).toEqual([]);
  });

  it('refreshes a clone whose hooks are installed by running lefthook install in the store', async () => {
    const commonDir = await makeInstalledCommonDir();
    const lefthook = makeRecordingLefthook({ ok: true, output: 'sync hooks: pre-commit, pre-push\n' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'refreshed' });
    expect(lefthook.calls).toEqual(['/store']);
  });

  it("fails with lefthook's message when lefthook install does not complete", async () => {
    const commonDir = await makeInstalledCommonDir();
    const lefthook = makeRecordingLefthook({ ok: false, message: 'lefthook is not on PATH' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'failed', reason: 'lefthook is not on PATH' });
  });

  it('fails when lefthook exits 0 but reports that it could not sync the remote', async () => {
    const commonDir = await makeInstalledCommonDir();
    const output =
      "│  Couldn't sync from https://github.com/williamthorsen/codeassembly. Will continue anyway: exit status 128\n";
    const lefthook = makeRecordingLefthook({ ok: true, output });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({
      status: 'failed',
      reason: 'lefthook could not reach the shared repository and kept its previous copy of the hooks',
    });
  });
});

// region | Helpers

/** Builds a fake git adapter whose common dir is `commonDir`. */
function gitWithCommonDir(commonDir: string) {
  return makeFakeGit({ findCommonDir: { ok: true, value: commonDir } });
}

/** Creates a git common dir that contains the checksum file that `lefthook install` writes. */
async function makeInstalledCommonDir(): Promise<string> {
  const commonDir = await makeTempDir('kb-refresh-git-');
  await mkdir(join(commonDir, 'info'));
  await writeFile(join(commonDir, 'info', 'lefthook.checksum'), '');
  return commonDir;
}

/** Builds a lefthook adapter that returns `answer` and records the `cwd` of each install. */
function makeRecordingLefthook(answer: LefthookAnswer): KbLefthook & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    install: ({ cwd }) => {
      calls.push(cwd);
      return answer;
    },
  };
}

// endregion | Helpers
