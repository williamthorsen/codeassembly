import { mkdir } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';

import { createRecord, mintId } from '@williamthorsen/memex';

import { writeExclusive } from '../filesystem/write-exclusive.ts';
import { detectStoreLayout } from '../layout/detect-store-layout.ts';
import { buildSourcePath, deriveSourceBasename, MEMEX_SOURCES_DIR, MEMEX_SOURCES_FOLDER } from '../layout/index.ts';
import { renderFrontmatterFields } from '../note-io/yaml-fields.ts';
import { computeSourceDigest, type KbSource, parseSource, renderSource } from '../records/source.ts';
import { requireStoreWritable } from '../store/guard-store-write.ts';
import { buildMemexSource, mapMemexSource } from '../store/map-memex.ts';
import { wrapMemexContent } from '../store/write-result.ts';
import { findSource } from './find-source.ts';

/** The document and its provenance, from which {@link writeSource} builds a source record. */
export interface SourceInput {
  /** An identifier unique per document, namespaced by the kind of document, such as `email:<message-id>`. */
  externalId: string;
  /** A UTC `YYYY-MM-DD` or `YYYY-MM-DDTHH:MM:SSZ` date. */
  date: string;
  author: string;
  recipients: readonly string[];
  title?: string;
  /** Further frontmatter fields, written after the declared ones. */
  extra?: Record<string, unknown>;
  /** The document verbatim. Its bytes are stored unchanged, line endings included. */
  document: string;
}

/** What {@link writeSource} did, where the record is, and the link with which a note's `sources` list cites it. */
export interface WriteSourceResult {
  /** `written` when this call created the record; `exists` when the store already contained one for the identifier. */
  status: 'written' | 'exists';
  /** The record's absolute path. */
  path: string;
  /** The record's store-relative, posix-separated path. */
  relativePath: string;
  /** The wikilink that cites the record, such as `[[source-3f2a…]]`, or `[[<slug>--<id>]]` in the memex layout. */
  link: string;
}

/**
 * Writes a source record into a store, computing its digest. A record that already exists for the identifier is never
 * overwritten: The call returns `exists` and leaves the file as it found it.
 *
 * In the legacy layout, the writer derives the path from the external identifier, and the write is atomic and
 * exclusive, so a concurrent reader never sees a partial record and two concurrent writers of one identifier yield one
 * `written` and one `exists`. In the memex layout, the writer looks the identifier up first and then writes through
 * memex's `createRecord`, which names the file after the title and a new id and sets `created-at` to the time of the
 * write; a source without a title takes its external identifier as the title. Two concurrent writers of one identifier
 * can both write there, and a later `findSource` for the identifier throws.
 *
 * Throws a `KbWriteGuardError` when the store refuses this release's writes, and throws on input that would not parse
 * back as a valid source record, on a source that memex's validation refuses, and on any I/O error other than the
 * target existing.
 */
export async function writeSource(input: { storePath: string; source: SourceInput }): Promise<WriteSourceResult> {
  const { storePath, source } = input;
  await requireStoreWritable({ root: storePath });
  const record: KbSource = {
    recordType: 'source',
    externalId: source.externalId,
    date: source.date,
    author: source.author,
    recipients: [...source.recipients],
    ...(source.title !== undefined && { title: source.title }),
    digest: computeSourceDigest(source.document),
    extra: source.extra ?? {},
    document: source.document,
  };
  if ((await detectStoreLayout(storePath)) === 'memex') return writeMemexSource(storePath, record);

  const relativePath = buildSourcePath(source.externalId);
  const path = join(storePath, relativePath);
  const result = { path, relativePath, link: `[[${deriveSourceBasename(source.externalId)}]]` };

  const { fields, body } = renderSource(record);
  const parsed = parseSource(fields, body);
  if (!parsed.ok) {
    throw new Error(`invalid source record for ${source.externalId}: ${parsed.errors.join('; ')}`);
  }

  await mkdir(dirname(path), { recursive: true });
  const created = await writeExclusive(path, `---\n${renderFrontmatterFields(fields)}\n---\n${body}`);
  return { status: created ? 'written' : 'exists', ...result };
}

// region | Helpers

/** Writes a source record into a memex store, unless the store already contains one for its identifier. */
async function writeMemexSource(storePath: string, source: KbSource): Promise<WriteSourceResult> {
  const found = await findSource({ storePath, externalId: source.externalId });
  if (found.status === 'present') {
    return { status: 'exists', path: found.path, relativePath: found.relativePath, link: found.link };
  }

  const now = new Date();
  const { recordType: _recordType, ...shared } = source;
  const { fields, body } = buildMemexSource({
    ...shared,
    recordType: 'document',
    kind: 'source',
    id: mintId(now),
    path: MEMEX_SOURCES_DIR,
    title: source.title ?? source.externalId,
  });
  const { id, 'record-type': recordType, kind, title, ...rest } = fields;
  const ordered = { id, 'record-type': recordType, kind, title, 'created-at': formatUtcSeconds(now), ...rest };
  const guard = mapMemexSource(wrapMemexContent({ fields: ordered, body }, MEMEX_SOURCES_DIR));
  if (!guard.ok) {
    throw new Error(`invalid source record for ${source.externalId}: ${guard.errors.join('; ')}`);
  }

  const written = await createRecord(storePath, { fields: ordered, body, directory: MEMEX_SOURCES_FOLDER });
  if (!written.ok) {
    const messages = written.findings.map((finding) => finding.message);
    throw new Error(`invalid source record for ${source.externalId}: ${messages.join('; ')}`);
  }
  const relativePath = written.record.path;
  return {
    status: 'written',
    path: join(storePath, relativePath),
    relativePath,
    link: `[[${basename(relativePath, '.md')}]]`,
  };
}

/** Formats an instant as a UTC `YYYY-MM-DDTHH:MM:SSZ` timestamp. */
function formatUtcSeconds(instant: Date): string {
  return instant.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

// endregion | Helpers
