import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { KbGit } from '../git/git.ts';
import type { KbLefthook } from '../lefthook/lefthook.ts';

/** What {@link refreshSharedHooks} did, with the reason when it did not refresh the shared hooks. */
export type RefreshOutcome = { status: 'refreshed' } | { status: 'skipped' | 'failed'; reason: string };

/**
 * Refreshes lefthook's cached copy of the shared hooks in a store's clone by running `lefthook install`, which
 * refetches every remote config whatever its `refetch_frequency`. The refresh runs only in a clone whose lefthook
 * hooks are installed, so that a clone without them does not gain hooks that its user did not install.
 */
export function refreshSharedHooks(input: { storePath: string; git: KbGit; lefthook: KbLefthook }): RefreshOutcome {
  const commonDir = input.git.findCommonDir({ cwd: input.storePath });
  if (!commonDir.ok) return { status: 'skipped', reason: 'the store is not in a git repository' };

  // `lefthook install` writes this file; its absence means that lefthook's hooks are not installed in the repository.
  if (!existsSync(join(commonDir.value, 'info', LEFTHOOK_CHECKSUM_FILE))) {
    return { status: 'skipped', reason: 'lefthook hooks are not installed in this clone' };
  }

  const answer = input.lefthook.install({ cwd: input.storePath });
  if (!answer.ok) return { status: 'failed', reason: answer.message };
  if (answer.output.includes(LEFTHOOK_SYNC_FAILURE)) {
    return {
      status: 'failed',
      reason: 'lefthook could not reach the shared repository and kept its previous copy of the hooks',
    };
  }
  return { status: 'refreshed' };
}

// region | Helpers

const LEFTHOOK_CHECKSUM_FILE = 'lefthook.checksum';

// The prefix of lefthook's warning for a remote config that it could not fetch. lefthook still exits 0, so the
// warning is the only signal that the cached copy was kept.
const LEFTHOOK_SYNC_FAILURE = "Couldn't sync";

// endregion | Helpers
