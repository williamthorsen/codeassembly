import { describeError } from '@williamthorsen/toolbelt.errors';

import { readMinWriterLevel } from '../config/load-config.ts';
import { resolveKbDir } from '../layout/index.ts';
import { KbWriteGuardError } from './kb-write-guard-error.ts';
import { WRITER_LEVEL } from './writer-level.ts';

/** Whether a store accepts this release's writes, and when it does not, the message that says why and what to do. */
export type StoreWriteGuard = { ok: true } | { ok: false; reason: 'outdated'; message: string };

/**
 * Reports whether the store at `root` accepts this release's writes: It refuses when its `.kb/config.yaml` declares
 * a `min-writer-level` above {@link WRITER_LEVEL}, or a value or a file that cannot be read.
 */
export async function guardStoreWrite(input: { root: string }): Promise<StoreWriteGuard> {
  const { root } = input;
  let level: number | undefined;
  try {
    level = await readMinWriterLevel({ kbRoot: { path: root, kbDir: resolveKbDir(root) } });
  } catch (error) {
    return refuse(`${describeError(error)}, so kb cannot tell whether this release may write to ${root}`);
  }
  if (level === undefined || level <= WRITER_LEVEL) return { ok: true };
  return refuse(
    `${root} requires writer level ${level}, and this kb writes at level ${WRITER_LEVEL}; upgrade ` +
      `@williamthorsen/kb, or the tool that bundles it, to a release whose writer level is at least ${level}`,
  );
}

/** Throws a {@link KbWriteGuardError} when {@link guardStoreWrite} refuses the store at `root`. */
export async function requireStoreWritable(input: { root: string }): Promise<void> {
  const guard = await guardStoreWrite(input);
  if (!guard.ok) throw new KbWriteGuardError({ storePath: input.root, message: guard.message });
}

// region | Helpers

/** Builds a refusal of the `outdated` reason. */
function refuse(message: string): StoreWriteGuard {
  return { ok: false, reason: 'outdated', message };
}

// endregion | Helpers
