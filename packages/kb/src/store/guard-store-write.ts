import { dirname, join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { readMinWriterLevel } from '../config/load-config.ts';
import { pathExists } from '../filesystem/exists.ts';
import { type KbGit, realGit } from '../git/git.ts';
import { detectStoreLayout } from '../layout/detect-store-layout.ts';
import { resolveKbDir, STORE_MANIFEST_FILE } from '../layout/index.ts';
import { KbWriteGuardError } from './kb-write-guard-error.ts';
import { WRITER_LEVEL } from './writer-level.ts';

/** Whether a store accepts this release's writes, and when it does not, the message that says why and what to do. */
export type StoreWriteGuard = { ok: true } | { ok: false; reason: 'outdated'; message: string };

/**
 * Reports whether the store at `root` accepts this release's writes: It refuses when its `.kb/config.yaml` declares
 * a `min-writer-level` above {@link WRITER_LEVEL}, or a value or a file that cannot be read, and, for a store in the
 * legacy layout, when the remote-tracking ref of its branch's upstream already has `store.yaml`, because another clone
 * converted the store. It reads that ref as the last fetch left it, so that a write stays fast and works offline, and
 * it skips the upstream check for a store outside a git repository, a branch without an upstream, or a failing git.
 */
export async function guardStoreWrite(input: { root: string; git?: KbGit }): Promise<StoreWriteGuard> {
  const { root } = input;
  let level: number | undefined;
  try {
    level = await readMinWriterLevel({ kbRoot: { path: root, kbDir: resolveKbDir(root) } });
  } catch (error) {
    return refuse(`${describeError(error)}, so kb cannot tell whether this release may write to ${root}`);
  }
  if (level !== undefined && level > WRITER_LEVEL) {
    return refuse(
      `${root} requires writer level ${level}, and this kb writes at level ${WRITER_LEVEL}; upgrade ` +
        `@williamthorsen/kb, or the tool that bundles it, to a release whose writer level is at least ${level}`,
    );
  }
  if ((await detectStoreLayout(root)) === 'memex' || !(await isInGitRepository(root))) return { ok: true };
  return checkUpstreamLayout(root, input.git ?? realGit);
}

/** Throws a {@link KbWriteGuardError} when {@link guardStoreWrite} refuses the store at `root`. */
export async function requireStoreWritable(input: { root: string; git?: KbGit }): Promise<void> {
  const guard = await guardStoreWrite(input);
  if (!guard.ok) throw new KbWriteGuardError({ storePath: input.root, message: guard.message });
}

// region | Helpers

/** Refuses a legacy clone whose upstream's remote-tracking ref has `store.yaml`, and accepts every other answer. */
function checkUpstreamLayout(root: string, git: KbGit): StoreWriteGuard {
  const upstream = git.findUpstream({ cwd: root });
  if (!upstream.ok) return { ok: true };
  const { ref } = upstream.value;
  const converted = git.hasPathAtRef({ cwd: root, ref, path: STORE_MANIFEST_FILE });
  if (!converted.ok || !converted.value) return { ok: true };
  return refuse(
    `${ref} already has ${STORE_MANIFEST_FILE}, so another clone converted the store at ${root} to the memex ` +
      'layout; run "git pull" there, then "kb check", and write again',
  );
}

/** Reports whether `path` or one of its ancestors contains `.git`, which a git working tree's root does. */
async function isInGitRepository(path: string): Promise<boolean> {
  let directory = path;
  let parent = dirname(directory);
  while (parent !== directory) {
    if (await pathExists(join(directory, '.git'))) return true;
    directory = parent;
    parent = dirname(directory);
  }
  return pathExists(join(directory, '.git'));
}

/** Builds a refusal of the `outdated` reason. */
function refuse(message: string): StoreWriteGuard {
  return { ok: false, reason: 'outdated', message };
}

// endregion | Helpers
