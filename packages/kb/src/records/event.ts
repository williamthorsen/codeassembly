import { homedir } from 'node:os';

import { asStringList, isValidDate } from '../note-io/field-validators.ts';

// The `event` record: the ULID-keyed observation captured to refine assertions. Its declared fields are the typed,
// validated contract; any other frontmatter field (e.g. `repo`) is preserved verbatim in `extra` for faithful
// round-trip and is promoted to a typed field by the operation that comes to depend on it.

/** The impact levels that an event may declare, ordered lowest to highest. */
export const EVENT_IMPACT_LEVELS = ['low', 'medium', 'high', 'critical'] as const;

/** An event's impact: the author's subjective, revisable rating of how much addressing the event matters. */
export type EventImpact = (typeof EVENT_IMPACT_LEVELS)[number];

// A widened-element set for membership tests: the `as const` tuple's literal element type rejects a `string` argument
// to `.includes`, and type assertions are banned, so the set's `.has(string)` is the assertion-free lookup.
const IMPACT_LEVEL_SET: ReadonlySet<string> = new Set(EVENT_IMPACT_LEVELS);

/** The values that an optional field treats as not supplied, the empty string included. */
const NOT_SUPPLIED_VALUES: ReadonlySet<unknown> = new Set([undefined, null, '']);

/** Reports whether a value is one of the declared {@link EVENT_IMPACT_LEVELS}. */
export function isEventImpact(value: unknown): value is EventImpact {
  return typeof value === 'string' && IMPACT_LEVEL_SET.has(value);
}

/** A parsed `event` record: its declared fields, the body, and any other frontmatter preserved in `extra`. */
export interface KbEvent {
  recordType: 'event';
  id: string;
  capturedAt: string;
  /** Harness-dependent provenance: absent when the harness that captured the event does not expose a session id. */
  session?: string;
  /** The capturing session's working directory; {@link renderEvent} writes one under the home directory as `~/…`. */
  cwd: string;
  summary: string;
  tags: string[];
  addressedBy: string[];
  impact?: EventImpact;
  extra: Record<string, unknown>;
  body: string;
}

/** The outcome of parsing frontmatter as an event: the typed record, or the validation errors that blocked it. */
export type ParseEventResult = { ok: true; record: KbEvent } | { ok: false; errors: string[] };

const TYPED_FIELDS = new Set([
  'recordType',
  'id',
  'captured-at',
  'session',
  'cwd',
  'summary',
  'tags',
  'addressed-by',
  'impact',
]);

/** Validates a frontmatter field map as an event and projects it onto a {@link KbEvent}, accumulating every error. */
export function parseEvent(fields: Record<string, unknown>, body: string): ParseEventResult {
  const errors: string[] = [];

  if (fields['recordType'] !== 'event') {
    errors.push('recordType: expected "event"');
  }

  const id = requireString(fields['id'], 'id', errors);
  const session = readOptionalNonEmptyString(fields['session'], 'session', errors);
  const cwd = requireString(fields['cwd'], 'cwd', errors);
  const summary = requireString(fields['summary'], 'summary', errors);

  let capturedAt: string | undefined;
  const rawCapturedAt = fields['captured-at'];
  if (typeof rawCapturedAt !== 'string') {
    errors.push('missing required field: captured-at');
  } else if (!isValidDate(rawCapturedAt)) {
    errors.push('captured-at: expected a YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ date');
  } else {
    capturedAt = rawCapturedAt;
  }

  const tags = readListField(fields['tags'], 'tags', errors);
  const addressedBy = readListField(fields['addressed-by'], 'addressed-by', errors);
  const impact = readImpactField(fields['impact'], errors);

  if (
    errors.length > 0 ||
    id === undefined ||
    capturedAt === undefined ||
    cwd === undefined ||
    summary === undefined ||
    tags === undefined ||
    addressedBy === undefined
  ) {
    return { ok: false, errors };
  }

  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (!TYPED_FIELDS.has(key)) {
      extra[key] = value;
    }
  }

  return {
    ok: true,
    record: {
      recordType: 'event',
      id,
      capturedAt,
      ...(session !== undefined && { session }),
      cwd,
      summary,
      tags,
      addressedBy,
      ...(impact !== undefined && { impact }),
      extra,
      body,
    },
  };
}

/**
 * Projects an event back to a frontmatter field map (declared fields first, then preserved `extra`) plus its body. An
 * empty `session` is omitted like an absent one, mirroring {@link parseEvent}: The two forms of "no session" have one
 * representation on both parse and render, so a record cannot reacquire the empty field on a write. A `cwd` under the
 * home directory (`options.home`, defaulting to the user's) is written in `~/` form, which the `paths.user-home` lint
 * accepts and which does not expose the username.
 */
export function renderEvent(
  record: KbEvent,
  options: { home?: string } = {},
): { fields: Record<string, unknown>; body: string } {
  const fields: Record<string, unknown> = {
    recordType: record.recordType,
    id: record.id,
    'captured-at': record.capturedAt,
    ...(record.session !== undefined && record.session.length > 0 && { session: record.session }),
    cwd: contractHomePath(record.cwd, options.home ?? homedir()),
    summary: record.summary,
  };
  if (record.tags.length > 0) {
    fields['tags'] = record.tags;
  }
  if (record.addressedBy.length > 0) {
    fields['addressed-by'] = record.addressedBy;
  }
  if (record.impact !== undefined) {
    fields['impact'] = record.impact;
  }
  Object.assign(fields, record.extra);
  return { fields, body: record.body };
}

// region | Helpers

/** Returns `path` with a leading `home` replaced by `~`, matching only on a whole path segment. */
function contractHomePath(path: string, home: string): string {
  const trimmedHome = home.replace(/\/+$/, '');
  if (trimmedHome.length === 0) {
    return path;
  }
  if (path === trimmedHome) {
    return '~';
  }
  if (path.startsWith(`${trimmedHome}/`)) {
    return `~${path.slice(trimmedHome.length)}`;
  }
  return path;
}

/** Reads the optional `impact` field, recording an error for a present value that is not a declared level. */
function readImpactField(value: unknown, errors: string[]): EventImpact | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (isEventImpact(value)) {
    return value;
  }
  errors.push(`impact: expected one of ${EVENT_IMPACT_LEVELS.join(', ')}`);
  return undefined;
}

/**
 * Reads an optional string-list field through {@link asStringList}, recording an error for a present value that is not
 * a list.
 */
function readListField(value: unknown, field: string, errors: string[]): string[] | undefined {
  const list = asStringList(value);
  if (list === null) {
    errors.push(`${field}: must be a list`);
    return undefined;
  }
  return list;
}

/**
 * Reads an optional string field for which the empty string means the same as absence: Both yield `undefined`, so
 * the record has one representation of "not supplied". A present non-string value records an error and
 * yields `undefined`.
 */
function readOptionalNonEmptyString(value: unknown, field: string, errors: string[]): string | undefined {
  if (NOT_SUPPLIED_VALUES.has(value)) {
    return undefined;
  }
  if (typeof value === 'string') {
    return value;
  }
  errors.push(`${field}: expected a string`);
  return undefined;
}

/** Reads a required string field, pushing an error when it is absent or empty; returns the value or `undefined`. */
function requireString(value: unknown, field: string, errors: string[]): string | undefined {
  if (typeof value === 'string' && value.length > 0) {
    return value;
  }
  errors.push(`missing required field: ${field}`);
  return undefined;
}

// endregion | Helpers
