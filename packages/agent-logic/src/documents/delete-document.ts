import { describeError } from '@williamthorsen/toolbelt.errors';
import type { FileStore, StoredFileEntry, StoreProblem } from '@williamthorsen/toolbelt.text-file-store/proposed';

import { isDocumentNameInUse } from './document-name.ts';

/**
 * The outcome of `deleteDocument`. A deletion that found the document succeeds even when a file could not be removed:
 * `filesKept` names each file that the store still holds, and `problems` states why, one problem per kept file.
 */
export type DocumentDeletion =
  | { ok: true; filesKept: string[]; problems: StoreProblem[] }
  | { ok: false; reason: DocumentDeletionFailure; problems: StoreProblem[] };

/** Why a deletion failed: a document not stored, or a store out of reach. */
export type DocumentDeletionFailure = 'missing' | 'unavailable';

/**
 * Deletes the stored document `name`: Removes its prompt and its visualization under either suffix, continuing past a
 * file that the store keeps. A file that is already gone when its removal runs counts as removed.
 */
export async function deleteDocument(store: FileStore, name: string): Promise<DocumentDeletion> {
  let entries: StoredFileEntry[];
  try {
    entries = await store.list();
  } catch (error) {
    return { ok: false, reason: 'unavailable', problems: [{ path: '', message: describeError(error) }] };
  }
  const files = entries
    .filter((entry) => isDocumentNameInUse(name, [entry]))
    .map((entry) => entry.name)
    .toSorted();
  if (files.length === 0) {
    return { ok: false, reason: 'missing', problems: [{ path: '', message: `${name} is not stored.` }] };
  }

  const filesKept: string[] = [];
  const problems: StoreProblem[] = [];
  for (const file of files) {
    const removal = await store.remove(file);
    if (!removal.ok && removal.reason !== 'missing') {
      filesKept.push(file);
      problems.push({ path: file, message: removal.message });
    }
  }
  return { ok: true, filesKept, problems };
}
