import { renderNote } from '../note-io/write-note.ts';
import { renderFrontmatterFields } from '../note-io/yaml-fields.ts';
import type { KbAssertionSource } from '../store/domain.ts';
import { buildMemexAssertion, buildMemexObservation, buildMemexSource } from '../store/map-memex.ts';
import { classifyLegacySource, renderMemexSource } from '../store/map-sources.ts';
import { lookupKey } from '../vault-integrity/wikilink-parse.ts';
import type { AssignedRecord } from './assign-paths.ts';
import { type LinkContext, rewriteRecordBody } from './rewrite-links.ts';
import type { ConversionRefusal } from './types.ts';

/**
 * Renders every record of a store in the memex layout, by its path after the moves. Fields take their memex names
 * through the `buildMemex*` mappings, a body's links are rewritten, and a source's text after its frontmatter is kept
 * byte for byte. `supersedes` and a one-sided `superseded-by` become one `supersedes` reference; each `sources` entry
 * becomes `{url}` or a reference; `superseded-by` and `addresses` are dropped.
 */
export function convertRecords(context: LinkContext): { texts: Map<string, string>; refusals: ConversionRefusal[] } {
  const refusals: ConversionRefusal[] = [];
  const records = context.assignment.records;
  const supersedes = reconcileSupersedes(context, refusals);
  const texts = new Map<string, string>();

  for (const assigned of records.values()) {
    texts.set(assigned.newPath, renderRecord(assigned, supersedes.get(assigned.record.path), context, refusals));
  }
  return { texts, refusals };
}

// region | Helpers

/** The fields that the conversion drops, each the inverse of a relation that memex derives from its other side. */
const DROPPED_FIELDS = new Set(['addresses', 'superseded-by']);

/** Matches a value that is a whole wikilink, capturing its inner text. */
const WIKILINK_VALUE = /^\[\[([^\]\n]+)\]\]$/;

/**
 * Converts legacy `sources` entries to their memex form, each record reference to its target's stem, or refuses an
 * entry that does not resolve to one record.
 */
function convertSourceEntries(
  sources: readonly KbAssertionSource[],
  path: string,
  context: LinkContext,
  refusals: ConversionRefusal[],
): KbAssertionSource[] {
  const converted: KbAssertionSource[] = [];
  for (const source of sources) {
    if (!('record' in source)) {
      converted.push(source);
      continue;
    }
    const target = resolveRecord(source.record, context);
    if (target === undefined) refusals.push(refuseSourcesEntry(path, source.record));
    else converted.push({ record: target.stem });
  }
  return converted;
}

/** Converts a legacy `sources` list held in a record's extra fields, or refuses a value that is not a list. */
function convertSources(
  value: unknown,
  path: string,
  context: LinkContext,
  refusals: ConversionRefusal[],
): unknown[] | undefined {
  if (!Array.isArray(value)) {
    refusals.push({ path, reason: 'sources is not a list' });
    return undefined;
  }
  const sources: KbAssertionSource[] = [];
  for (const entry of value) {
    const source = classifyLegacySource(entry);
    if (source === undefined) refusals.push(refuseSourcesEntry(path, entry));
    else sources.push(source);
  }
  return convertSourceEntries(sources, path, context, refusals).map(renderMemexSource);
}

/** Returns a record's extra fields without the dropped ones, and with `sources` converted when it has one. */
function convertExtra(
  extra: Readonly<Record<string, unknown>>,
  path: string,
  context: LinkContext,
  refusals: ConversionRefusal[],
): Record<string, unknown> {
  const converted: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(extra)) {
    if (DROPPED_FIELDS.has(name)) continue;
    converted[name] = name === 'sources' ? convertSources(value, path, context, refusals) : value;
  }
  return converted;
}

/**
 * Returns the record that each assertion supersedes, by legacy path, from its `supersedes` and from the
 * `superseded-by` of the record that it replaces, refusing a value that does not resolve to one record and a pair
 * whose two sides name different records.
 */
function reconcileSupersedes(context: LinkContext, refusals: ConversionRefusal[]): Map<string, AssignedRecord> {
  const records = context.assignment.records;
  const supersedes = new Map<string, AssignedRecord>();
  const supersededBy = new Map<string, AssignedRecord>();

  for (const { record } of records.values()) {
    if (record.recordType !== 'assertion') continue;
    const relations: [string, unknown, Map<string, AssignedRecord>][] = [
      ['supersedes', record.record.supersedes, supersedes],
      ['superseded-by', record.record.extra['superseded-by'], supersededBy],
    ];
    for (const [field, value, map] of relations) {
      if (value === undefined) continue;
      const target = typeof value === 'string' ? resolveRecord(value, context) : undefined;
      if (target === undefined) refusals.push({ path: record.path, reason: `${field} does not name one record` });
      else map.set(record.path, target);
    }
  }

  const supersededOlder = new Set(supersedes.values().map((older) => older.record.path));
  for (const [newer, older] of supersedes) {
    const replacement = supersededBy.get(older.record.path);
    if (replacement !== undefined && replacement.record.path !== newer) {
      refusals.push({
        path: newer,
        reason: `supersedes names ${older.record.path}, whose superseded-by names ${replacement.record.path}`,
      });
    }
  }
  for (const [older, newer] of supersededBy) {
    const declared = supersedes.get(newer.record.path);
    const olderRecord = records.get(older);
    if (declared !== undefined && declared.record.path !== older) {
      refusals.push({
        path: older,
        reason: `superseded-by names ${newer.record.path}, whose supersedes names ${declared.record.path}`,
      });
    } else if (declared === undefined && !supersededOlder.has(older) && olderRecord !== undefined) {
      supersedes.set(newer.record.path, olderRecord);
    }
  }
  return supersedes;
}

/** Renders one record's memex text, adding the refusals of its links, relations, and `sources` to `refusals`. */
function renderRecord(
  assigned: AssignedRecord,
  supersedes: AssignedRecord | undefined,
  context: LinkContext,
  refusals: ConversionRefusal[],
): string {
  const { record: inventoried, id } = assigned;
  if (inventoried.recordType === 'source') {
    const { fields } = buildMemexSource({ ...inventoried.record, id });
    const { id: _id, 'record-type': recordType, kind, title, ...rest } = fields;
    const created = { 'created-at': inventoried.record.date };
    const ordered = { id, 'record-type': recordType, kind, ...(title !== undefined && { title }), ...created, ...rest };
    return `---\n${renderFrontmatterFields(ordered)}\n---\n${inventoried.tail}`;
  }

  const { path } = inventoried;
  const linked = rewriteRecordBody(inventoried.record.body, path, context);
  refusals.push(...linked.refusals);
  const extra = convertExtra(inventoried.record.extra, path, context, refusals);

  if (inventoried.recordType === 'observation') {
    // An empty home leaves `cwd` as written, so that the conversion does not depend on the machine that runs it.
    const { fields, body } = buildMemexObservation({ ...inventoried.record, extra, body: linked.body }, { home: '' });
    return renderNote(fields, body);
  }
  const { supersedes: _legacy, ...assertion } = inventoried.record;
  const { fields, body } = buildMemexAssertion({
    ...assertion,
    id,
    ...(supersedes !== undefined && { supersedes: supersedes.stem }),
    ...(assertion.sources !== undefined && {
      sources: convertSourceEntries(assertion.sources, path, context, refusals),
    }),
    extra,
    body: linked.body,
  });
  return renderNote(fields, body);
}

/** Builds the refusal of a `sources` entry that is neither a URL nor a link to one record. */
function refuseSourcesEntry(path: string, entry: unknown): ConversionRefusal {
  return { path, reason: `the sources entry ${JSON.stringify(entry)} is not a URL or a link to a record` };
}

/**
 * Resolves a relation's value to a record: a store-relative path, or a title link, written as a wikilink or bare,
 * that resolves by basename as a body link does.
 */
function resolveRecord(value: string, context: LinkContext): AssignedRecord | undefined {
  const records = context.assignment.records;
  const byPath = records.get(value);
  if (byPath !== undefined) return byPath;
  const inner = WIKILINK_VALUE.exec(value)?.[1] ?? value;
  const target = (inner.split('|', 1)[0] ?? '').split('#', 1)[0]?.trim() ?? '';
  const paths = [...(context.index.get(lookupKey(target)) ?? [])];
  const [path] = paths;
  return paths.length === 1 && path !== undefined ? records.get(path) : undefined;
}

// endregion | Helpers
