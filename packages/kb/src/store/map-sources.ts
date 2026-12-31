import type { StoreLayout } from '../layout/detect-store-layout.ts';
import { isRecord } from '../type-guards.ts';
import type { KbAssertionSource, KbExternalSource } from './domain.ts';

// Each layout's `sources` list maps onto the same entries. The legacy layout holds a list of strings, each a URL or a
// reference to a record. The memex layout holds `$defs/source` of memex's `common.schema.json`: a reference string, or
// an object of at least one of `kind`, `ref`, and `url`.

/** The outcome of parsing a `sources` list: the entries, or the errors that blocked them. */
export type SourcesParseResult = { ok: true; sources: KbAssertionSource[] } | { ok: false; errors: string[] };

/** Matches a URL with a scheme. */
const URL_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * Classifies one legacy `sources` entry by its shape: a URL is an external source, and any other non-empty string is
 * a reference to a record as written. Returns `undefined` for an entry that is not a non-empty string.
 */
export function classifyLegacySource(entry: unknown): KbAssertionSource | undefined {
  if (typeof entry !== 'string' || entry.trim() === '') return undefined;
  return URL_PATTERN.test(entry) ? { url: entry } : { record: entry };
}

/** Parses a legacy `sources` list. */
export function parseLegacySources(value: unknown): SourcesParseResult {
  return parseList(value, (entry) => {
    const source = classifyLegacySource(entry);
    return source ?? `sources: the entry ${JSON.stringify(entry)} is not a URL or a reference to a record`;
  });
}

/** Parses a memex `sources` list, checking each reference against memex's reference pattern. */
export function parseMemexSources(value: unknown): SourcesParseResult {
  return parseList(value, parseMemexSource);
}

/**
 * Parses the `sources` field of a record's other fields in the given layout. A record without the field has no
 * `sources`; one with the field returns its entries, an empty list included.
 */
export function parseSourcesField(
  extra: Readonly<Record<string, unknown>>,
  layout: StoreLayout,
): { ok: true; sources?: KbAssertionSource[] } | { ok: false; errors: string[] } {
  if (!Object.hasOwn(extra, 'sources')) return { ok: true };
  const parsed = layout === 'memex' ? parseMemexSources(extra['sources']) : parseLegacySources(extra['sources']);
  return parsed.ok ? { ok: true, sources: parsed.sources } : parsed;
}

/**
 * Renders entries as a legacy `sources` list. An external source holding only a `url` that the legacy layout reads
 * back as a URL becomes the URL; any other external source is kept as an object, which the legacy layout cannot
 * hold, so that parsing it back reports it.
 */
export function renderLegacySources(sources: readonly KbAssertionSource[]): unknown[] {
  return sources.map((source) => {
    if ('record' in source) return source.record;
    const external = renderExternal(source);
    const isBareUrl = Object.keys(external).length === 1 && source.url !== undefined && URL_PATTERN.test(source.url);
    return isBareUrl ? source.url : external;
  });
}

/** Renders one entry in the memex form: a reference string, or an object of the external source's fields. */
export function renderMemexSource(source: KbAssertionSource): unknown {
  return 'record' in source ? source.record : renderExternal(source);
}

/** Renders entries as a memex `sources` list. */
export function renderMemexSources(sources: readonly KbAssertionSource[]): unknown[] {
  return sources.map(renderMemexSource);
}

// region | Helpers

/** The fields of an external source, in the order in which memex's schema declares them. */
const EXTERNAL_FIELDS = ['kind', 'ref', 'url'] as const;

/** The pattern of `$defs/reference` in memex's `common.schema.json`: `<slug>--<ulid>`, or a bare ULID. */
const MEMEX_REFERENCE = /^([a-z0-9]+(-[a-z0-9]+)*--)?[0-7][0-9A-HJKMNP-TV-Z]{25}$/;

/** Parses a list, each entry through `parseEntry`, which returns the entry or the error that rejects it. */
function parseList(value: unknown, parseEntry: (entry: unknown) => KbAssertionSource | string): SourcesParseResult {
  if (!Array.isArray(value)) return { ok: false, errors: ['sources: expected a list'] };
  const sources: KbAssertionSource[] = [];
  const errors: string[] = [];
  for (const entry of value) {
    const parsed = parseEntry(entry);
    if (typeof parsed === 'string') errors.push(parsed);
    else sources.push(parsed);
  }
  return errors.length === 0 ? { ok: true, sources } : { ok: false, errors };
}

/** Parses one memex `sources` entry, or returns the error that rejects it. */
function parseMemexSource(entry: unknown): KbAssertionSource | string {
  if (typeof entry === 'string') {
    return MEMEX_REFERENCE.test(entry)
      ? { record: entry }
      : `sources: the entry ${JSON.stringify(entry)} is not a record reference (<slug>--<ulid>)`;
  }
  const rejection = `sources: the entry ${JSON.stringify(entry)} is not a reference or an object of kind, ref, and url`;
  if (!isRecord(entry)) return rejection;
  const names = Object.keys(entry);
  const isExternal =
    names.length > 0 &&
    names.every((name) => EXTERNAL_FIELDS.some((field) => field === name)) &&
    Object.values(entry).every((field) => typeof field === 'string' && field !== '');
  if (!isExternal) return rejection;
  const external: KbExternalSource = {};
  for (const field of EXTERNAL_FIELDS) {
    const fieldValue = entry[field];
    if (typeof fieldValue === 'string') external[field] = fieldValue;
  }
  return external;
}

/** Returns the external source's fields that are set, in schema order. */
function renderExternal(source: KbExternalSource): Record<string, string> {
  const rendered: Record<string, string> = {};
  for (const field of EXTERNAL_FIELDS) {
    const fieldValue = source[field];
    if (fieldValue !== undefined) rendered[field] = fieldValue;
  }
  return rendered;
}

// endregion | Helpers
