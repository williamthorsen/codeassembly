import { readdir, readFile } from 'node:fs/promises';
import { basename, join, sep } from 'node:path';

import { detectStoreLayout } from '../layout/detect-store-layout.ts';
import { buildSourcePath, deriveSourceBasename, MEMEX_SOURCES_DIR } from '../layout/index.ts';
import { readNoteContent } from '../note-io/read-note.ts';
import { type KbSource, parseSource } from '../records/source.ts';
import { buildLegacySource } from '../store/map-legacy.ts';
import { mapMemexSource } from '../store/map-memex.ts';
import { wrapMemexContent } from '../store/write-result.ts';
import { isEnoent } from '../type-guards.ts';

/** Whether a store contains a document, and when it does, the record and the link that cites it. */
export type FindSourceResult =
  { status: 'absent' } | { status: 'present'; path: string; relativePath: string; link: string; record: KbSource };

/**
 * Looks up the source record of an external identifier, so that a consumer can skip a document that the store already
 * contains. A record whose digest no longer matches its document is still `present`: The lookup answers whether the
 * store contains the document, and `kb check` reports a changed body.
 *
 * In the legacy layout, the lookup reads the one path derived from the identifier, and throws when the file there does
 * not parse as a source record or stores another identifier, because neither can be reported as the document's
 * presence or absence. In the memex layout, whose file names do not derive from the identifier, the lookup reads every
 * file under `records/sources/` without opening the rest of the store, and throws when a file that names the
 * identifier is not a valid source record or when two files name it.
 */
export async function findSource(input: { storePath: string; externalId: string }): Promise<FindSourceResult> {
  if ((await detectStoreLayout(input.storePath)) === 'memex') return findMemexSource(input);
  const relativePath = buildSourcePath(input.externalId);
  const path = join(input.storePath, relativePath);

  let content: string;
  try {
    content = await readFile(path, 'utf8');
  } catch (error) {
    if (isEnoent(error)) return { status: 'absent' };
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

// region | Helpers

/** Looks up the source record of an external identifier in a memex store. */
async function findMemexSource(input: { storePath: string; externalId: string }): Promise<FindSourceResult> {
  let names: string[];
  try {
    names = await readdir(join(input.storePath, MEMEX_SOURCES_DIR), { recursive: true });
  } catch (error) {
    if (isEnoent(error)) return { status: 'absent' };
    throw error;
  }

  const found: Array<Extract<FindSourceResult, { status: 'present' }>> = [];
  const relativePaths = names
    .map((name) => `${MEMEX_SOURCES_DIR}/${name.split(sep).join('/')}`)
    .filter((relativePath) => relativePath.endsWith('.md') && relativePath.split('/').every((s) => !s.startsWith('.')))
    .toSorted();
  for (const relativePath of relativePaths) {
    const path = join(input.storePath, relativePath);
    const { fields, body, error } = readNoteContent(await readFile(path, 'utf8'));
    if (error !== undefined || fields['external-id'] !== input.externalId) continue;
    // memex's reader drops the blank line that separates the body from its frontmatter, and the mapping expects that.
    const mapped = mapMemexSource(wrapMemexContent({ fields, body: body.replace(/^\n/, '') }, relativePath));
    if (!mapped.ok) throw new Error(`${path} is not a valid source record: ${mapped.errors.join('; ')}`);
    found.push({
      status: 'present',
      path,
      relativePath,
      link: `[[${basename(relativePath, '.md')}]]`,
      record: buildLegacySource(mapped.record),
    });
  }
  const [first, second] = found;
  if (second !== undefined) {
    throw new Error(`${first?.relativePath} and ${second.relativePath} both store "${input.externalId}"`);
  }
  return first ?? { status: 'absent' };
}

// endregion | Helpers
