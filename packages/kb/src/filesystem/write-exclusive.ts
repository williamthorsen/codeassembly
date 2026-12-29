import { randomBytes } from 'node:crypto';
import { link, unlink, writeFile } from 'node:fs/promises';

/**
 * Writes `content` to `path` through a sibling temp file that is hard-linked into place, returning `false` without
 * writing when `path` already exists. `link` fails with `EEXIST` rather than replace its target, which makes the
 * creation exclusive, and the content is complete before the link makes it visible.
 */
export async function writeExclusive(path: string, content: string): Promise<boolean> {
  const tempPath = `${path}.${randomBytes(8).toString('hex')}.tmp`;
  await writeFile(tempPath, content, 'utf8');
  try {
    await link(tempPath, path);
    return true;
  } catch (error) {
    if (isErrorWithCode(error, 'EEXIST')) return false;
    throw error;
  } finally {
    try {
      await unlink(tempPath);
    } catch {
      // The caller needs the write's outcome; a failed cleanup must not mask it.
    }
  }
}

// region | Helpers

/** Reports whether a thrown value is a Node error with the given `code`. */
function isErrorWithCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

// endregion | Helpers
