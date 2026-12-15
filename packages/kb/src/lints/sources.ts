import { basename } from 'node:path';

import { deriveSourceBasename, SOURCES_DIR } from '../layout/index.ts';
import { asStringList } from '../note-io/field-validators.ts';
import { computeSourceDigest, type KbSource, parseSource } from '../records/source.ts';
import type { Finding } from '../types.ts';
import { lookupKey, scanWikilinks } from '../vault-integrity/wikilink-parse.ts';

/** The note fields that the source rules read. */
export interface SourcesNote {
  path: string;
  /** The note's path relative to the KB root, slash-separated. */
  relativePath: string;
  fields: Record<string, unknown>;
  body: string;
  /** Frontmatter parse or absence diagnostic. */
  error?: string;
}

/**
 * Checks the store's source records and the citations of them, reporting every defect as an error. A source record is
 * immutable evidence, so unlike the other record kinds it is validated here as well as at write time:
 *
 * - `sources.invalid`: a note under `content/sources/` that does not parse as a source record, once per error.
 * - `sources.body-changed`: a source record whose document no longer matches its `digest`.
 * - `sources.misplaced`: a source record whose file name is not the one derived from its `external-id`, which the
 *   lookup by identifier would not find.
 * - `sources.citation-unresolved`: a wikilink entry of any note's `sources` list that does not name exactly one valid
 *   source record of this store. An entry that is not a wikilink, such as a URL, is not a citation and is skipped.
 */
export function sourceFindings(notes: readonly SourcesNote[]): Finding[] {
  const findings: Finding[] = [];
  const validSourcePaths = new Set<string>();

  for (const note of notes) {
    if (!isSourceRecordPath(note.relativePath)) continue;
    const record = validateSourceRecord(note, findings);
    if (record !== undefined) validSourcePaths.add(note.path);
  }

  const index = buildBasenameIndex(notes);
  for (const note of notes) {
    findings.push(...citationFindings(note, index, validSourcePaths));
  }
  return findings;
}

/** Reports whether a store-relative path is inside the sources directory. */
export function isSourceRecordPath(relativePath: string): boolean {
  return relativePath.startsWith(`${SOURCES_DIR}/`);
}

// region | Helpers

/** Maps each note's basename, without `.md`, to the paths of the notes that share it. */
function buildBasenameIndex(notes: readonly SourcesNote[]): ReadonlyMap<string, readonly string[]> {
  const index = new Map<string, string[]>();
  for (const note of notes) {
    const key = basename(note.relativePath).replace(/\.md$/, '');
    index.set(key, [...(index.get(key) ?? []), note.path]);
  }
  return index;
}

/** Reports each wikilink entry of a note's `sources` list that does not resolve to one valid source record. */
function citationFindings(
  note: SourcesNote,
  index: ReadonlyMap<string, readonly string[]>,
  validSourcePaths: ReadonlySet<string>,
): Finding[] {
  const entries = asStringList(note.fields['sources']) ?? [];
  const findings: Finding[] = [];
  for (const entry of entries) {
    for (const link of scanWikilinks(entry)) {
      const reason = describeUnresolvedCitation(link, index, validSourcePaths);
      if (reason === undefined) continue;
      findings.push({
        path: note.path,
        rule: 'sources.citation-unresolved',
        severity: 'error',
        message: `the sources entry ${link.match} ${reason}`,
      });
    }
  }
  return findings;
}

/** Describes why a citation does not resolve, or returns `undefined` when it names exactly one valid source record. */
function describeUnresolvedCitation(
  link: { store?: string; target: string },
  index: ReadonlyMap<string, readonly string[]>,
  validSourcePaths: ReadonlySet<string>,
): string | undefined {
  if (link.store !== undefined) {
    return `names the store "${link.store}"; a citation must name a source record in this store`;
  }
  const paths = index.get(lookupKey(link.target)) ?? [];
  if (paths.length === 0) return 'does not resolve to any note';
  if (paths.length > 1) return `resolves to ${paths.length} notes, so it does not name one source record`;
  const [path] = paths;
  if (path === undefined || !validSourcePaths.has(path)) return 'does not resolve to a valid source record';
  return undefined;
}

/** Builds an error-severity finding of a rule against a note. */
function makeError(note: SourcesNote, rule: string, message: string): Finding {
  return { path: note.path, rule, severity: 'error', message };
}

/** Validates one note under the sources directory, appending its findings; returns the record when it parsed. */
function validateSourceRecord(note: SourcesNote, findings: Finding[]): KbSource | undefined {
  if (note.error !== undefined) {
    findings.push(makeError(note, 'sources.invalid', note.error));
    return undefined;
  }
  const parsed = parseSource(note.fields, note.body);
  if (!parsed.ok) {
    for (const error of parsed.errors) findings.push(makeError(note, 'sources.invalid', error));
    return undefined;
  }

  const { record } = parsed;
  if (computeSourceDigest(record.document) !== record.digest) {
    findings.push(
      makeError(
        note,
        'sources.body-changed',
        'the document no longer matches its digest; a source record is immutable',
      ),
    );
  }
  const expectedBasename = deriveSourceBasename(record.externalId);
  if (basename(note.relativePath) !== `${expectedBasename}.md`) {
    findings.push(
      makeError(
        note,
        'sources.misplaced',
        `the record's external-id derives the file name ${expectedBasename}.md, so a lookup by identifier does not find it`,
      ),
    );
  }
  return record;
}

// endregion | Helpers
