import { describeError } from '@williamthorsen/toolbelt.errors';
import type { FileStore, StoredFileEntry, StoreProblem } from '@williamthorsen/toolbelt.text-file-store/proposed';

import { dropPromptLogicSuffix, isPromptLogicFileName } from '../schema/prompt-logic-file-name.ts';
import { buildDocumentFileNames, isDocumentNameInUse, PROMPT_FILE_SUFFIX } from './document-name.ts';

/**
 * The outcome of `renameDocument`. A rename that stored every file under the new name succeeds even when an old file
 * could not be removed, and `oldFilesKept` names each such file. A rename that failed leaves the document under its old
 * name, and `stranded` names each file written under the new name that could not be removed again.
 */
export type DocumentRename =
  | { ok: true; name: string; oldFilesKept: string[] }
  | { ok: false; reason: DocumentRenameFailure; problems: StoreProblem[]; stranded: string[] };

/** Why a rename failed: a document not stored, a new name in use, a refusal, or a store out of reach. */
export type DocumentRenameFailure = 'in-use' | 'missing' | 'refused' | 'unavailable';

/**
 * Renames the stored document `from` to `to`: Writes each of its files under `to` without replacing one, the prompt
 * first, and removes the old files once every write has succeeded. The visualization is written under
 * `.prompt-logic.json` whichever suffix it had. A write that fails removes the files already written, so that the
 * store holds the document under its old name alone. A store that already holds a file under the new name, including
 * a case-insensitive store asked to change only the name's case, reports the name as in use.
 */
export async function renameDocument(store: FileStore, from: string, to: string): Promise<DocumentRename> {
  if (from === to) return { ok: true, name: to, oldFilesKept: [] };
  let entries: StoredFileEntry[];
  try {
    entries = await store.list();
  } catch (error) {
    return fail('unavailable', [{ path: '', message: describeError(error) }]);
  }
  const moves = planMoves(from, to, entries);
  if (moves.length === 0) return fail('missing', [{ path: '', message: `${from} is not stored.` }]);
  if (isDocumentNameInUse(to, entries)) return fail('in-use', [{ path: '', message: `${to} is already stored.` }]);

  const texts: string[] = [];
  for (const { source } of moves) {
    const read = await store.read(source);
    if (!read.ok) return fail(read.reason, [{ path: source, message: read.message }]);
    texts.push(read.text);
  }

  const written: string[] = [];
  for (const [index, { target }] of moves.entries()) {
    const write = await store.write(target, texts[index] ?? '', { replace: false });
    if (!write.ok) {
      const stranded = await removeAll(store, written.toReversed());
      return fail(write.reason === 'exists' ? 'in-use' : write.reason, write.problems, stranded);
    }
    written.push(target);
  }

  const oldFiles = moves.flatMap(({ source, shadowed }) => [source, ...shadowed]);
  return { ok: true, name: to, oldFilesKept: await removeAll(store, oldFiles) };
}

// region | Helpers
/** A stored file that a rename moves, and any legacy visualization that the moved one shadows and that it removes. */
interface Move {
  source: string;
  target: string;
  shadowed: string[];
}

/** Returns a failed rename. */
function fail(reason: DocumentRenameFailure, problems: StoreProblem[], stranded: string[] = []): DocumentRename {
  return { ok: false, reason, problems, stranded };
}

/**
 * Returns the moves that rename the document `from` to `to`, the prompt first. When the store holds the visualization
 * under both suffixes, the `.prompt-logic.json` one moves and the legacy one is removed with it.
 */
function planMoves(from: string, to: string, entries: StoredFileEntry[]): Move[] {
  const oldNames = buildDocumentFileNames(from);
  const newNames = buildDocumentFileNames(to);
  const names = new Set(entries.map(({ name }) => name));
  const visualizations = [...names]
    .filter((name) => isPromptLogicFileName(name) && dropPromptLogicSuffix(name) === from)
    .toSorted((a, b) => Number(b === oldNames.visualization) - Number(a === oldNames.visualization));
  const moves: Move[] = [];
  if (names.has(`${from}${PROMPT_FILE_SUFFIX}`)) {
    moves.push({ source: oldNames.prompt, target: newNames.prompt, shadowed: [] });
  }
  const [visualization, ...shadowed] = visualizations;
  if (visualization !== undefined) moves.push({ source: visualization, target: newNames.visualization, shadowed });
  return moves;
}

/** Removes each named file, and returns the names of those that the store still holds; a file not stored is removed. */
async function removeAll(store: FileStore, names: string[]): Promise<string[]> {
  const kept: string[] = [];
  for (const name of names) {
    const removal = await store.remove(name);
    if (!removal.ok && removal.reason !== 'missing') kept.push(name);
  }
  return kept;
}
// endregion | Helpers
