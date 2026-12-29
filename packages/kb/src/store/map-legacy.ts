import { type KbAssertion, parseAssertion } from '../records/assertion.ts';
import { type KbEvent, parseEvent } from '../records/event.ts';
import { type KbSource, parseSource } from '../records/source.ts';
import type { KbObservation, KbStoredAssertion, KbStoredSource, MapRecordResult } from './domain.ts';

/** Maps a legacy assertion file's frontmatter and body onto a {@link KbStoredAssertion}. */
export function mapLegacyAssertion(
  fields: Record<string, unknown>,
  body: string,
  path: string,
): MapRecordResult<KbStoredAssertion> {
  const parsed = parseAssertion(fields, body);
  return parsed.ok ? { ok: true, record: projectAssertion(parsed.record, { path }) } : parsed;
}

/** Maps a legacy event file's frontmatter and body onto a {@link KbObservation}. */
export function mapLegacyEvent(
  fields: Record<string, unknown>,
  body: string,
  path: string,
): MapRecordResult<KbObservation> {
  const parsed = parseEvent(fields, body);
  return parsed.ok ? { ok: true, record: projectObservation(parsed.record, path) } : parsed;
}

/** Maps a legacy source file's frontmatter and body onto a {@link KbStoredSource}. */
export function mapLegacySource(
  fields: Record<string, unknown>,
  body: string,
  path: string,
): MapRecordResult<KbStoredSource> {
  const parsed = parseSource(fields, body);
  return parsed.ok ? { ok: true, record: projectSource(parsed.record, { path }) } : parsed;
}

/**
 * Projects a parsed assertion onto the domain model. `superseded-by` goes to `extra`, because memex derives the
 * inverse of `supersedes` rather than storing it.
 */
export function projectAssertion(assertion: KbAssertion, location: { path: string; id?: string }): KbStoredAssertion {
  return {
    recordType: 'assertion',
    ...(location.id !== undefined && { id: location.id }),
    path: location.path,
    title: assertion.title,
    createdAt: assertion.created,
    updatedAt: assertion.updated,
    ...(assertion.lastVerified !== undefined && { verifiedAt: assertion.lastVerified }),
    tags: assertion.tags,
    addressedBy: assertion.addressedBy,
    ...(assertion.supersedes !== undefined && { supersedes: assertion.supersedes }),
    extra: {
      ...assertion.extra,
      ...(assertion.supersededBy !== undefined && { 'superseded-by': assertion.supersededBy }),
    },
    body: stripSeparator(assertion.body),
  };
}

/** Projects a parsed event onto the domain model's observation. */
export function projectObservation(event: KbEvent, path: string): KbObservation {
  return {
    recordType: 'observation',
    id: event.id,
    path,
    createdAt: event.capturedAt,
    title: event.summary,
    ...(event.session !== undefined && { session: event.session }),
    cwd: event.cwd,
    tags: event.tags,
    addressedBy: event.addressedBy,
    ...(event.impact !== undefined && { impact: event.impact }),
    extra: event.extra,
    body: stripSeparator(event.body),
  };
}

/** Projects a parsed source onto the domain model. */
export function projectSource(source: KbSource, location: { path: string; id?: string }): KbStoredSource {
  return {
    recordType: 'document',
    kind: 'source',
    ...(location.id !== undefined && { id: location.id }),
    path: location.path,
    externalId: source.externalId,
    date: source.date,
    author: source.author,
    recipients: source.recipients,
    ...(source.title !== undefined && { title: source.title }),
    digest: source.digest,
    extra: source.extra,
    document: source.document,
  };
}

// region | Helpers

/** Drops the one blank line that separates a note's body from its frontmatter, as memex's reader does. */
function stripSeparator(body: string): string {
  return body.startsWith('\n') ? body.slice(1) : body;
}

// endregion | Helpers
