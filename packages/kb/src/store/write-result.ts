import type { Finding, MemexRecord, RecordChanges } from '@williamthorsen/memex';

import type { MapRecordResult } from './domain.ts';

/**
 * Why a record writer did not write: the target already exists, the record is not valid, the target is absent, or the
 * store refuses this release's writes.
 */
export type KbWriteRefusal = 'exists' | 'invalid' | 'not-found' | 'outdated';

/** The outcome of a record writer: the domain record as written, or the refusal and the errors that explain it. */
export type KbWriteResult<T> = { ok: true; record: T } | { ok: false; reason: KbWriteRefusal; errors: string[] };

/** Builds a refusal of the given reason. */
export function refuse<T>(reason: KbWriteRefusal, errors: readonly string[]): KbWriteResult<T> {
  return { ok: false, reason, errors: [...errors] };
}

/**
 * Converts the findings of a failed memex write into a refusal: `exists` when memex reports a `duplicate-id`, and
 * `invalid` otherwise, with each finding as `<field>: <message>`.
 */
export function refuseFromFindings<T>(findings: readonly Finding[]): KbWriteResult<T> {
  const reason = findings.some((finding) => finding.code === 'duplicate-id') ? 'exists' : 'invalid';
  return refuse(
    reason,
    findings.map((finding) => (finding.field === undefined ? finding.message : `${finding.field}: ${finding.message}`)),
  );
}

/**
 * Converts the outcome of mapping a record that a writer has just written back onto the domain model. A failure means
 * that the written file does not read back as the record type, which the writer's own guard should have prevented.
 */
export function resultFromMapping<T>(mapping: MapRecordResult<T>): KbWriteResult<T> {
  return mapping.ok ? mapping : refuse('invalid', mapping.errors);
}

/**
 * Computes the memex changes that turn `current` into `next`: each field whose value differs is set, each field absent
 * from `next` is removed, and the body is set when it differs. An unchanged field is left out of the update, so that
 * its place and comments in the file stay as they are.
 */
export function diffMemexContent(
  current: Pick<MemexRecord, 'fields' | 'body'>,
  next: { fields: Readonly<Record<string, unknown>>; body: string },
): RecordChanges {
  const fields: Record<string, unknown> = {};
  const names = new Set([...Object.keys(current.fields), ...Object.keys(next.fields)]);
  for (const name of names) {
    if (!Object.hasOwn(next.fields, name)) {
      fields[name] = undefined;
    } else if (JSON.stringify(current.fields[name]) !== JSON.stringify(next.fields[name])) {
      fields[name] = next.fields[name];
    }
  }
  return { fields, ...(current.body !== next.body && { body: next.body }) };
}

/** Wraps a memex frontmatter and body as the record that a mapping reads, for a guard before the record is written. */
export function wrapMemexContent(
  content: { fields: Record<string, unknown>; body: string },
  path: string,
): MemexRecord {
  const id = content.fields['id'];
  return {
    id: typeof id === 'string' ? id : '',
    fields: content.fields,
    body: content.body,
    path,
    storeId: '',
    version: '',
  };
}
