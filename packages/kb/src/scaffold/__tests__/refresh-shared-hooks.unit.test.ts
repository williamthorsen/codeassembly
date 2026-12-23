import { describe, expect, it } from 'vitest';

import { makeFakeGit } from '../../test-utils/make-fake-git.ts';
import { makeFakeLefthook } from '../../test-utils/make-fake-lefthook.ts';
import { makeLefthookCommonDir } from '../../test-utils/make-lefthook-common-dir.ts';
import { refreshSharedHooks } from '../refresh-shared-hooks.ts';

describe('refreshSharedHooks', () => {
  it('skips a store outside a git repository without running lefthook', () => {
    const lefthook = makeFakeLefthook();

    const outcome = refreshSharedHooks({ storePath: '/store', git: makeFakeGit(), lefthook });

    expect(outcome).toEqual({ status: 'skipped', reason: 'the store is not in a git repository' });
  });

  it('skips a clone whose lefthook hooks are not installed without running lefthook', async () => {
    const commonDir = await makeLefthookCommonDir({ installed: false });
    const lefthook = makeFakeLefthook();

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'skipped', reason: 'lefthook hooks are not installed in this clone' });
  });

  it('refreshes a clone whose hooks are installed by running lefthook install in the store', async () => {
    const commonDir = await makeLefthookCommonDir({ installed: true });
    const lefthook = makeFakeLefthook({ ok: true, output: 'sync hooks: pre-commit, pre-push\n' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'refreshed' });
    expect(lefthook.calls).toEqual(['/store']);
  });

  it("fails with lefthook's message when lefthook install does not complete", async () => {
    const commonDir = await makeLefthookCommonDir({ installed: true });
    const lefthook = makeFakeLefthook({ ok: false, message: 'lefthook is not on PATH' });

    const outcome = refreshSharedHooks({ storePath: '/store', git: gitWithCommonDir(commonDir), lefthook });

    expect(outcome).toEqual({ status: 'failed', reason: 'lefthook is not on PATH' });
  });

  it('fails when lefthook exits 0 but reports that it could not sync the remote', async () => {
    const commonDir = await makeLefthookCommonDir({ installed: true });
    const output =
      "│  Couldn't sync from https://github.com/williamthorsen/codeassembly. Will continue anyway: exit status 128\n";
    const lefthook = makeFakeLefthook({ ok: true, output });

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

// endregion | Helpers
