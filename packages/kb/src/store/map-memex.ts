import type { MemexRecord } from '@williamthorsen/memex';

import { parseAssertion, renderAssertion } from '../records/assertion.ts';
import { parseEvent, renderEvent } from '../records/event.ts';
import { parseSource, renderSource } from '../records/source.ts';
import type { KbObservation, KbStoredAssertion, KbStoredSource, MapRecordResult } from './domain.ts';
import {
  buildLegacyAssertion,
  buildLegacyEvent,
  buildLegacySource,
  projectAssertion,
  projectObservation,
  projectSource,
} from './map-legacy.ts';
import { parseSourcesField, renderMemexSources } from './map-sources.ts';

// Each mapping renames a memex record's fields to the legacy names that `kb`'s record parsers validate, parses them,
// and names the memex field in each error, so that one set of validators serves both layouts. Each `buildMemex*`
// function runs the same path backwards: It renders the legacy record and renames its fields to the memex names.

/** A memex record's frontmatter, under the file's field names, and its body without the separating blank line. */
export interface MemexRecordContent {
  fields: Record<string, unknown>;
  body: string;
}

/** Builds the memex frontmatter and body of a domain assertion, the inverse of {@link mapMemexAssertion}. */
export function buildMemexAssertion(assertion: KbStoredAssertion): MemexRecordContent {
  const rendered = renderAssertion(buildLegacyAssertion(assertion, renderMemexSources));
  return {
    fields: { ...leadingFields(assertion.id, 'assertion'), ...renameToMemex(rendered.fields, ASSERTION_NAMES) },
    body: assertion.body,
  };
}

/**
 * Builds the memex frontmatter and body of a domain observation, the inverse of {@link mapMemexObservation}. As
 * `renderEvent` does, it writes a `cwd` under the home directory in `~/` form.
 */
export function buildMemexObservation(observation: KbObservation, options: { home?: string } = {}): MemexRecordContent {
  const rendered = renderEvent(buildLegacyEvent(observation), options);
  return {
    fields: { ...leadingFields(observation.id, 'observation'), ...renameToMemex(rendered.fields, OBSERVATION_NAMES) },
    body: observation.body,
  };
}

/**
 * Builds the memex frontmatter and body of a domain source, the inverse of {@link mapMemexSource}. The body is the
 * document verbatim.
 */
export function buildMemexSource(source: KbStoredSource): MemexRecordContent {
  const rendered = renderSource(buildLegacySource(source));
  return {
    fields: { ...leadingFields(source.id, 'document'), kind: 'source', ...renameToMemex(rendered.fields, NO_RENAMES) },
    body: source.document,
  };
}

/** Maps a memex `assertion` record onto a {@link KbStoredAssertion}. */
export function mapMemexAssertion(record: MemexRecord): MapRecordResult<KbStoredAssertion> {
  const typeErrors = checkRecordType(record, 'assertion');
  const fields = { ...renameFields(record.fields, ASSERTION_NAMES, ['id']), recordType: 'assertion' };
  const parsed = parseAssertion(fields, restoreSeparator(record.body));
  if (!parsed.ok || typeErrors.length > 0) {
    return {
      ok: false,
      errors: [...typeErrors, ...(parsed.ok ? [] : translateErrors(parsed.errors, ASSERTION_NAMES))],
    };
  }
  const sources = parseSourcesField(parsed.record.extra, 'memex');
  if (!sources.ok) return sources;
  return { ok: true, record: projectAssertion(parsed.record, { path: record.path, id: record.id, ...sources }) };
}

/** Maps a memex `observation` record onto a {@link KbObservation}. */
export function mapMemexObservation(record: MemexRecord): MapRecordResult<KbObservation> {
  const typeErrors = checkRecordType(record, 'observation');
  const fields = { ...renameFields(record.fields, OBSERVATION_NAMES, []), recordType: 'event' };
  const parsed = parseEvent(fields, restoreSeparator(record.body));
  if (!parsed.ok || typeErrors.length > 0) {
    return {
      ok: false,
      errors: [...typeErrors, ...(parsed.ok ? [] : translateErrors(parsed.errors, OBSERVATION_NAMES))],
    };
  }
  return { ok: true, record: projectObservation(parsed.record, record.path) };
}

/**
 * Maps a memex `document` record of kind `source` onto a {@link KbStoredSource}. The record's `created-at` is not part
 * of the domain model, and its body is the verbatim document.
 */
export function mapMemexSource(record: MemexRecord): MapRecordResult<KbStoredSource> {
  const typeErrors = checkRecordType(record, 'document', 'source');
  const fields = { ...renameFields(record.fields, NO_RENAMES, ['id', 'kind', 'created-at']), recordType: 'source' };
  const parsed = parseSource(fields, restoreSeparator(record.body));
  if (!parsed.ok || typeErrors.length > 0) {
    return { ok: false, errors: [...typeErrors, ...(parsed.ok ? [] : parsed.errors)] };
  }
  return { ok: true, record: projectSource(parsed.record, { path: record.path, id: record.id }) };
}

// region | Helpers

/** The memex name of each field whose legacy name differs, for an assertion. */
const ASSERTION_NAMES: ReadonlyMap<string, string> = new Map([
  ['created', 'created-at'],
  ['last-verified', 'verified-at'],
  ['updated', 'updated-at'],
]);

/**
 * Returns the fields that a memex record opens with: its id, when it has one, and its record type. Spread first, they
 * keep their position when the rendered fields repeat the id.
 */
function leadingFields(id: string | undefined, recordType: string): Record<string, unknown> {
  return { ...(id !== undefined && { id }), 'record-type': recordType };
}

/** Reports a record whose `record-type`, or `kind` when one is given, is not the one that the mapping expects. */
function checkRecordType(record: MemexRecord, recordType: string, kind?: string): string[] {
  const errors: string[] = [];
  if (record.fields['record-type'] !== recordType) errors.push(`record-type: expected "${recordType}"`);
  if (kind !== undefined && record.fields['kind'] !== kind) errors.push(`kind: expected "${kind}"`);
  return errors;
}

/** The empty rename map: A source's field names are the same in both layouts. */
const NO_RENAMES: ReadonlyMap<string, string> = new Map();

/** The memex name of each field whose legacy name differs, for an observation. */
const OBSERVATION_NAMES: ReadonlyMap<string, string> = new Map([
  ['captured-at', 'created-at'],
  ['summary', 'title'],
]);

/**
 * Returns a copy of memex `fields` under their legacy names, without `record-type` and the `omitted` fields, which the
 * mapping checks itself or the domain model takes from elsewhere.
 */
function renameFields(
  fields: Readonly<Record<string, unknown>>,
  names: ReadonlyMap<string, string>,
  omitted: readonly string[],
): Record<string, unknown> {
  const legacyNameOf = new Map([...names].map(([legacy, memex]) => [memex, legacy]));
  const renamed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (name === 'record-type' || omitted.includes(name)) continue;
    renamed[legacyNameOf.get(name) ?? name] = value;
  }
  return renamed;
}

/** Returns a copy of legacy `fields` under their memex names, without the legacy `recordType`. */
function renameToMemex(
  fields: Readonly<Record<string, unknown>>,
  names: ReadonlyMap<string, string>,
): Record<string, unknown> {
  const renamed: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(fields)) {
    if (name === 'recordType') continue;
    renamed[names.get(name) ?? name] = value;
  }
  return renamed;
}

/**
 * Puts back the blank line that separates a body from its frontmatter, which memex's reader removes and `kb`'s parsers
 * and projections remove again, so that a body beginning with a blank line keeps it, as in the legacy layout.
 */
function restoreSeparator(body: string): string {
  return `\n${body}`;
}

/** Rewrites the legacy field name that opens or closes each parser error to its memex name. */
function translateErrors(errors: readonly string[], names: ReadonlyMap<string, string>): string[] {
  return errors.map((error) => {
    for (const [legacy, memex] of names) {
      if (error.startsWith(`${legacy}:`)) return `${memex}${error.slice(legacy.length)}`;
      if (error === `missing required field: ${legacy}`) return `missing required field: ${memex}`;
    }
    return error;
  });
}

// endregion | Helpers
