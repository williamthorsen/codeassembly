import { randomBytes } from 'node:crypto';
import { link, mkdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { requireLegacyLayout } from '../layout/detect-store-layout.ts';
import { buildSourcePath, deriveSourceBasename } from '../layout/index.ts';
import { renderFrontmatterFields } from '../note-io/yaml-fields.ts';
import { computeSourceDigest, parseSource, renderSource } from '../records/source.ts';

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
  /** The wikilink that cites the record, such as `[[source-3f2a…]]`. */
  link: string;
}

/**
 * Writes a source record into a store, computing its digest and deriving its path from the external identifier. A
 * record that already exists for the identifier is never overwritten: The call returns `exists` and leaves the file
 * as it found it. The write is atomic and exclusive, so a concurrent reader never sees a partial record and two
 * concurrent writers of one identifier yield one `written` and one `exists`.
 *
 * Throws on input that would not parse back as a valid source record, on a store in the memex layout, which this
 * writer does not support, and on any I/O error other than the target existing.
 */
export async function writeSource(input: { storePath: string; source: SourceInput }): Promise<WriteSourceResult> {
  const { storePath, source } = input;
  await requireLegacyLayout(storePath, 'writeSource');
  const relativePath = buildSourcePath(source.externalId);
  const path = join(storePath, relativePath);
  const result = { path, relativePath, link: `[[${deriveSourceBasename(source.externalId)}]]` };

  const { fields, body } = renderSource({
    recordType: 'source',
    externalId: source.externalId,
    date: source.date,
    author: source.author,
    recipients: [...source.recipients],
    ...(source.title !== undefined && { title: source.title }),
    digest: computeSourceDigest(source.document),
    extra: source.extra ?? {},
    document: source.document,
  });
  const parsed = parseSource(fields, body);
  if (!parsed.ok) {
    throw new Error(`invalid source record for ${source.externalId}: ${parsed.errors.join('; ')}`);
  }

  await mkdir(dirname(path), { recursive: true });
  const created = await writeExclusive(path, `---\n${renderFrontmatterFields(fields)}\n---\n${body}`);
  return { status: created ? 'written' : 'exists', ...result };
}

// region | Helpers

/**
 * Writes `content` to `path` through a sibling temp file that is hard-linked into place, returning `false` without
 * writing when `path` already exists. `link` fails with `EEXIST` rather than replace its target, which makes the
 * creation exclusive, and the content is complete before the link makes it visible.
 */
async function writeExclusive(path: string, content: string): Promise<boolean> {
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

/** Reports whether a thrown value is a Node error with the given `code`. */
function isErrorWithCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

// endregion | Helpers
