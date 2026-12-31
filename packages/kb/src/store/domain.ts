import type { EventImpact } from '../records/event.ts';

// The layout-independent records that a store reader returns. Field names follow the memex format, so a record reads
// the same whichever layout its store is in; `path` is store-relative and posix-separated.

/** An observation: the episodic note that an agent captures, called an `event` in the legacy layout. */
export interface KbObservation {
  recordType: 'observation';
  id: string;
  path: string;
  createdAt: string;
  title: string;
  /** Absent when the harness that captured the observation does not expose a session id. */
  session?: string;
  cwd: string;
  tags: string[];
  addressedBy: string[];
  impact?: EventImpact;
  extra: Record<string, unknown>;
  body: string;
}

/** An assertion: a curated note of what is known. */
export interface KbStoredAssertion {
  recordType: 'assertion';
  /** Absent in the legacy layout, which does not give an assertion an id. */
  id?: string;
  path: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  verifiedAt?: string;
  tags: string[];
  addressedBy: string[];
  /** The reference as written: a title link in the legacy layout, and a `<slug>--<ulid>` stem in the memex layout. */
  supersedes?: string;
  /** The evidence for the assertion. Absent when the record does not have a `sources` field. */
  sources?: KbAssertionSource[];
  extra: Record<string, unknown>;
  body: string;
}

/**
 * One entry of an assertion's `sources`: a reference to a record, or material outside the store. A `record` is the
 * reference as written, the legacy entry (such as a `[[title]]` link) in the legacy layout and a `<slug>--<ulid>` stem
 * in the memex layout.
 */
export type KbAssertionSource = KbExternalSource | { record: string };

/** Material outside every store, named by at least one of its fields, as memex's `source` object is. */
export interface KbExternalSource {
  kind?: string;
  ref?: string;
  url?: string;
}

/** A source: an external document stored verbatim, a `document` of kind `source` in the memex layout. */
export interface KbStoredSource {
  recordType: 'document';
  kind: 'source';
  /** Absent in the legacy layout, which keys a source by its external id. */
  id?: string;
  path: string;
  externalId: string;
  date: string;
  author: string;
  recipients: string[];
  title?: string;
  digest: string;
  extra: Record<string, unknown>;
  document: string;
}

/** The outcome of mapping one record file onto the domain model: the record, or the errors that blocked it. */
export type MapRecordResult<T> = { ok: true; record: T } | { ok: false; errors: string[] };
