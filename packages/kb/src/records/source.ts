import { createHash } from 'node:crypto';

import { asStringList, isValidDate } from '../note-io/field-validators.ts';

// The `source` record: an external document, such as an email, stored verbatim as evidence that notes cite. Its
// declared fields state where the document came from; any other frontmatter field is preserved in `extra`. The
// document is the note body after the one blank line that separates it from the frontmatter, and `digest` fixes its
// bytes, so that a change to it is detectable.

/** A parsed `source` record: its declared fields, the verbatim document, and any other frontmatter in `extra`. */
export interface KbSource {
  recordType: 'source';
  /** An identifier unique per document, such as an email's `Message-ID`, namespaced by the kind of document. */
  externalId: string;
  date: string;
  author: string;
  recipients: string[];
  /** The document's own title, such as an email's subject. */
  title?: string;
  /** `sha256:` and the hex SHA-256 of the document's UTF-8 bytes. */
  digest: string;
  extra: Record<string, unknown>;
  document: string;
}

/** The outcome of parsing frontmatter as a source: the typed record, or the validation errors that blocked it. */
export type ParseSourceResult = { ok: true; record: KbSource } | { ok: false; errors: string[] };

/** Computes a document's digest in the form that the `digest` field stores. */
export function computeSourceDigest(document: string): string {
  return `${DIGEST_PREFIX}${createHash('sha256').update(document, 'utf8').digest('hex')}`;
}

/**
 * Validates a frontmatter field map as a source and projects it onto a {@link KbSource}, accumulating every error. The
 * digest's format is validated here; whether it matches the document is the store check's concern.
 */
export function parseSource(fields: Record<string, unknown>, body: string): ParseSourceResult {
  const errors: string[] = [];

  if (fields['recordType'] !== 'source') {
    errors.push('recordType: expected "source"');
  }

  const externalId = requireString(fields['external-id'], 'external-id', errors);
  const author = requireString(fields['author'], 'author', errors);

  const date = requireDate(fields['date'], errors);

  let recipients: string[] | undefined;
  if (fields['recipients'] === undefined) {
    errors.push('missing required field: recipients');
  } else {
    const list = asStringList(fields['recipients']);
    if (list === null) {
      errors.push('recipients: must be a list');
    } else {
      recipients = list;
    }
  }

  let title: string | undefined;
  if (fields['title'] !== undefined) {
    if (typeof fields['title'] === 'string' && fields['title'].length > 0) {
      title = fields['title'];
    } else {
      errors.push('title: expected a non-empty string');
    }
  }

  const digest = requireDigest(fields['digest'], errors);

  if (
    errors.length > 0 ||
    externalId === undefined ||
    author === undefined ||
    date === undefined ||
    recipients === undefined ||
    digest === undefined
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
      recordType: 'source',
      externalId,
      date,
      author,
      recipients,
      ...(title !== undefined && { title }),
      digest,
      extra,
      document: body.startsWith('\n') ? body.slice(1) : body,
    },
  };
}

/**
 * Projects a source back to a frontmatter field map (declared fields first, then preserved `extra`) plus its body: the
 * separating newline followed by the document.
 */
export function renderSource(record: KbSource): { fields: Record<string, unknown>; body: string } {
  const fields: Record<string, unknown> = {
    recordType: record.recordType,
    'external-id': record.externalId,
    date: record.date,
    author: record.author,
    recipients: record.recipients,
  };
  if (record.title !== undefined) {
    fields['title'] = record.title;
  }
  fields['digest'] = record.digest;
  Object.assign(fields, record.extra);
  return { fields, body: `\n${record.document}` };
}

// region | Helpers

const DIGEST_PREFIX = 'sha256:';

const DIGEST_PATTERN = /^sha256:[0-9a-f]{64}$/;

const TYPED_FIELDS = new Set(['recordType', 'external-id', 'date', 'author', 'recipients', 'title', 'digest']);

/** Reads the required `date`, pushing an error when it is absent or not a valid UTC instant. */
function requireDate(value: unknown, errors: string[]): string | undefined {
  if (typeof value !== 'string') {
    errors.push('missing required field: date');
    return undefined;
  }
  if (!isValidDate(value)) {
    errors.push('date: expected a YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ date');
    return undefined;
  }
  return value;
}

/** Reads the required `digest`, pushing an error when it is absent or not in the stored form. */
function requireDigest(value: unknown, errors: string[]): string | undefined {
  if (typeof value !== 'string') {
    errors.push('missing required field: digest');
    return undefined;
  }
  if (!DIGEST_PATTERN.test(value)) {
    errors.push('digest: expected "sha256:" and 64 lowercase hex digits');
    return undefined;
  }
  return value;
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
