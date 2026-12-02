import type { CanonicalFile } from '../../src/scaffold/canonical-set.ts';

/** The verdict on one canonical file: present and as kb requires it, or not, with what is wrong. */
export type CanonicalFileVerdict = { ok: true } | { ok: false; detail: string };

/**
 * Judges one canonical file from its content, `undefined` when it is absent. A managed file must match its seed
 * exactly; a seeded file need only be present.
 */
export function judgeCanonicalFile(file: CanonicalFile, content: string | undefined): CanonicalFileVerdict {
  if (content === undefined) {
    return { ok: false, detail: 'absent' };
  }
  if (file.ownership === 'seeded') {
    return { ok: true };
  }
  // A managed seed doesn't draw on the store's name or declaration, which only seeded files take.
  return content === file.render({ name: '' }) ? { ok: true } : { ok: false, detail: 'differs from the kb seed' };
}
