import { mkdir, rm, rmdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { writeAtomic } from '../filesystem/write-atomic.ts';
import type { KbGitWriter } from '../git/git.ts';
import { isRecord } from '../type-guards.ts';
import type { StoreConversion } from './types.ts';

/** The message of the commit that moves the store's files. */
export const MOVE_COMMIT_MESSAGE = "Move the store's records to the memex layout";

/** The message of the commit that rewrites the moved files and the store's own files. */
export const REWRITE_COMMIT_MESSAGE = 'Convert the store to the memex layout';

/** The commits that a conversion made, or the step at which it stopped and the move commit made before it, if any. */
export type ApplyResult =
  | { ok: true; commits: { move?: string; rewrite: string } }
  | { ok: false; step: string; message: string; moveCommit?: string };

/**
 * Applies a planned conversion to the store at `storePath` in two commits, both limited to the store and made without
 * the repository's hooks: one that renames every moved file with `git mv` and changes nothing else, so that
 * `git log --follow` follows each file across it, then one that writes and deletes the rest and stages those paths
 * alone, so that a file that the store ignores stays untracked. Because git does not track folders, `git mv` leaves
 * each folder that it empties on disk, and the run removes them. A failure stops the run where it happened and reports
 * the move commit when it exists, without undoing it. A conversion without any moves, such as that of a store without
 * records, makes the second commit alone.
 */
export async function applyConversion(input: {
  storePath: string;
  conversion: StoreConversion;
  writer: KbGitWriter;
}): Promise<ApplyResult> {
  const { storePath, conversion, writer } = input;
  let moveCommit: string | undefined;
  if (conversion.moves.length > 0) {
    for (const move of conversion.moves) {
      const moved = writer.movePath({ cwd: storePath, from: move.from, to: move.to });
      if (!moved.ok) return { ok: false, step: `move ${move.from} to ${move.to}`, message: moved.message };
    }
    const move = writer.commitDirectory({ cwd: storePath, message: MOVE_COMMIT_MESSAGE });
    if (!move.ok) return { ok: false, step: 'commit the moves', message: move.message };
    moveCommit = move.value;
  }

  const stopped = moveCommit === undefined ? {} : { moveCommit };
  try {
    await removeEmptiedFolders(storePath, conversion);
    for (const [path, text] of Object.entries(conversion.writes)) {
      await mkdir(dirname(join(storePath, path)), { recursive: true });
      await writeAtomic(join(storePath, path), text);
    }
    for (const path of conversion.deletions) await rm(join(storePath, path));
  } catch (error) {
    return { ok: false, step: 'write the converted files', message: describeError(error), ...stopped };
  }
  const staged = writer.stagePaths({
    cwd: storePath,
    paths: [...Object.keys(conversion.writes), ...conversion.deletions],
  });
  if (!staged.ok) return { ok: false, step: 'stage the converted files', message: staged.message, ...stopped };
  const rewrite = writer.commitDirectory({ cwd: storePath, message: REWRITE_COMMIT_MESSAGE });
  if (!rewrite.ok) return { ok: false, step: 'commit the converted files', message: rewrite.message, ...stopped };

  return { ok: true, commits: { ...(moveCommit !== undefined && { move: moveCommit }), rewrite: rewrite.value } };
}

// region | Helpers

/**
 * Removes each folder that the moves emptied, from the deepest up, stopping at the store's root. `rmdir` refuses a
 * folder that still contains anything, such as an ignored file, which then stays.
 */
async function removeEmptiedFolders(storePath: string, conversion: StoreConversion): Promise<void> {
  const folders = new Set<string>();
  for (const move of conversion.moves) {
    for (let folder = dirname(move.from); folder !== '.'; folder = dirname(folder)) folders.add(folder);
  }
  const deepestFirst = [...folders].toSorted((a, b) => b.split('/').length - a.split('/').length);
  for (const folder of deepestFirst) {
    try {
      await rmdir(join(storePath, folder));
    } catch (error) {
      if (!isExpectedRmdirError(error)) throw error;
    }
  }
}

/** The `rmdir` error codes for a folder that still contains something or is already gone. */
const EXPECTED_RMDIR_CODES: ReadonlySet<unknown> = new Set(['EEXIST', 'ENOENT', 'ENOTEMPTY']);

/** Reports whether an `rmdir` error means that the folder still contains something or is already gone. */
function isExpectedRmdirError(error: unknown): boolean {
  return isRecord(error) && EXPECTED_RMDIR_CODES.has(error['code']);
}

// endregion | Helpers
