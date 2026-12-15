import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { buildSourcePath, deriveSourceBasename } from '../layout/index.ts';
import { readNoteContent } from '../note-io/read-note.ts';
import { type KbSource, parseSource } from '../records/source.ts';

/** Whether a store contains a document, and when it does, the record and the link that cites it. */
export type FindSourceResult =
  { status: 'absent' } | { status: 'present'; path: string; relativePath: string; link: string; record: KbSource };

/**
 * Looks up the source record of an external identifier by reading the one path derived from it, so that a consumer can
 * skip a document that the store already contains. A record whose digest no longer matches its document is still
 * `present`: The lookup answers whether the store contains the document, and `kb check` reports a changed body.
 *
 * Throws when the file at the derived path does not parse as a source record, or stores another identifier, because
 * neither can be reported as the document's presence or absence.
 */
export async function findSource(input: { storePath: string; externalId: string }): Promise<FindSourceResult> {
  const relativePath = buildSourcePath(input.externalId);
  const path = join(input.storePath, relativePath);

  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return { status: 'absent' };
    throw error;
  }

  const { fields, body, error } = readNoteContent(content);
  if (error !== undefined) {
    throw new Error(`${path} is not a valid source record: ${error}`);
  }
  const parsed = parseSource(fields, body);
  if (!parsed.ok) {
    throw new Error(`${path} is not a valid source record: ${parsed.errors.join('; ')}`);
  }
  if (parsed.record.externalId !== input.externalId) {
    throw new Error(`${path} stores the external identifier "${parsed.record.externalId}", not "${input.externalId}"`);
  }
  return {
    status: 'present',
    path,
    relativePath,
    link: `[[${deriveSourceBasename(input.externalId)}]]`,
    record: parsed.record,
  };
}
