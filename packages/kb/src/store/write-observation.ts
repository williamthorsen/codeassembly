import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import { createRecord, openStores } from '@williamthorsen/memex';

import { writeAtomic } from '../filesystem/write-atomic.ts';
import { writeExclusive } from '../filesystem/write-exclusive.ts';
import { detectStoreLayout } from '../layout/detect-store-layout.ts';
import { buildEventPath, KB_MEMEX_OBSERVATION_PROVENANCE_FIELDS, resolveEventsDir } from '../layout/index.ts';
import { readNote } from '../note-io/read-note.ts';
import { renderNote } from '../note-io/write-note.ts';
import { type EventImpact, parseEvent, renderEvent } from '../records/event.ts';
import { isEnoent } from '../type-guards.ts';
import type { KbObservation } from './domain.ts';
import { guardStoreWrite } from './guard-store-write.ts';
import { buildLegacyEvent, mapLegacyEvent } from './map-legacy.ts';
import { buildMemexObservation, mapMemexObservation } from './map-memex.ts';
import { findRequiredRemovals, mergeExtra } from './record-changes.ts';
import {
  diffMemexContent,
  type KbWriteResult,
  refuse,
  refuseFromFindings,
  resultFromMapping,
  wrapMemexContent,
} from './write-result.ts';

/** A new observation: every domain field but its path, which the writer derives from the id and the layout. */
export type NewObservation = Omit<KbObservation, 'recordType' | 'path'>;

/**
 * The changes that {@link updateObservation} makes. Each named field is set; `impact` set to `undefined` is removed.
 * `extra` merges into the record's other fields, and a key set to `undefined` there is removed. The provenance fields
 * (`id`, `createdAt`, `session`, `cwd`, and `repo` and `harness` in `extra`) cannot change.
 */
export interface ObservationChanges {
  title?: string;
  body?: string;
  tags?: string[];
  addressedBy?: string[];
  impact?: EventImpact | undefined;
  extra?: Record<string, unknown>;
}

/**
 * Writes a new observation in the layout that the store at `root` has: `content/events/<id>.md` in the legacy layout,
 * created exclusively, and a record through memex's `createRecord` in the memex layout, which does not parse the rest
 * of the store. An observation whose id the store already contains is refused as `exists`, and one whose id is not a
 * single filename segment as `invalid`. `home` is the directory that a `cwd` under it is written relative to, as `~/`,
 * and defaults to the user's.
 */
export async function createObservation(input: {
  root: string;
  observation: NewObservation;
  home?: string;
}): Promise<KbWriteResult<KbObservation>> {
  const { root, observation } = input;
  const idDefect = describeIdDefect(observation.id);
  if (idDefect !== undefined) return refuse('invalid', [idDefect]);
  const writable = await guardStoreWrite({ root });
  if (!writable.ok) return refuse('outdated', [writable.message]);
  const options = input.home === undefined ? {} : { home: input.home };
  const relativePath = buildEventPath(observation.id);
  const record: KbObservation = { recordType: 'observation', path: relativePath, ...observation };

  if ((await detectStoreLayout(root)) === 'memex') {
    const content = buildMemexObservation(record, options);
    const guard = mapMemexObservation(wrapMemexContent(content, relativePath));
    if (!guard.ok) return refuse('invalid', guard.errors);
    const written = await createRecord(root, content);
    return written.ok ? resultFromMapping(mapMemexObservation(written.record)) : refuseFromFindings(written.findings);
  }

  const { fields, body } = renderEvent(buildLegacyEvent(record), options);
  const guard = parseEvent(fields, body);
  if (!guard.ok) return refuse('invalid', guard.errors);
  await mkdir(resolveEventsDir(root), { recursive: true });
  const created = await writeExclusive(join(root, relativePath), renderNote(fields, body));
  if (!created) return refuse('exists', [`the store already contains an observation with the id ${observation.id}`]);
  return resultFromMapping(mapLegacyEvent(fields, body, relativePath));
}

/**
 * Changes the named fields of the observation whose id is `id`, in the layout that the store at `root` has, and never
 * renames its file. A change to a provenance field or an id that is not a single filename segment is refused as
 * `invalid`, and an id that the store does not contain as `not-found`; neither writes anything. The memex layout
 * updates the record through memex, which opens the whole store and rewrites only the fields whose values change.
 */
export async function updateObservation(input: {
  root: string;
  id: string;
  changes: ObservationChanges;
  home?: string;
}): Promise<KbWriteResult<KbObservation>> {
  const { root, id, changes } = input;
  const idDefect = describeIdDefect(id);
  if (idDefect !== undefined) return refuse('invalid', [idDefect]);
  const options = input.home === undefined ? {} : { home: input.home };
  const provenanceDefects = describeProvenanceDefects(changes);
  if (provenanceDefects.length > 0) return refuse('invalid', provenanceDefects);
  const writable = await guardStoreWrite({ root });
  if (!writable.ok) return refuse('outdated', [writable.message]);

  if ((await detectStoreLayout(root)) === 'memex') {
    const store = (await openStores([root])).stores[0];
    const current = store?.get(id);
    if (store === undefined || current === undefined || current.fields['record-type'] !== 'observation') {
      return refuse('not-found', [`the store does not contain an observation with the id ${id}`]);
    }
    const mapped = mapMemexObservation(current);
    if (!mapped.ok) return refuse('invalid', mapped.errors);
    const next = applyObservationChanges(mapped.record, changes);
    if (!next.ok) return next;
    const content = buildMemexObservation(next.record, options);
    const guard = mapMemexObservation(wrapMemexContent(content, current.path));
    if (!guard.ok) return refuse('invalid', guard.errors);
    const written = await store.update(id, diffMemexContent(current, content));
    return written.ok ? resultFromMapping(mapMemexObservation(written.record)) : refuseFromFindings(written.findings);
  }

  const relativePath = buildEventPath(id);
  const path = join(root, relativePath);
  let note;
  try {
    note = await readNote(path);
  } catch (error) {
    if (isEnoent(error)) return refuse('not-found', [`the store does not contain an observation with the id ${id}`]);
    throw error;
  }
  if (note.error !== undefined) return refuse('invalid', [note.error]);
  const mapped = mapLegacyEvent(note.fields, note.body, relativePath);
  if (!mapped.ok) return refuse('invalid', mapped.errors);
  const next = applyObservationChanges(mapped.record, changes);
  if (!next.ok) return next;
  const { fields, body } = renderEvent(buildLegacyEvent(next.record), options);
  const guard = parseEvent(fields, body);
  if (!guard.ok) return refuse('invalid', guard.errors);
  await writeAtomic(path, renderNote(fields, body));
  return resultFromMapping(mapLegacyEvent(fields, body, relativePath));
}

// region | Helpers

/** Describes why `id` cannot name an observation's file, or returns `undefined` when it is one filename segment. */
function describeIdDefect(id: string): string | undefined {
  if (id === '' || id === '.' || id === '..' || /[/\\\0]/.test(id)) {
    return `id: ${JSON.stringify(id)} is not a single filename segment`;
  }
  return undefined;
}

/** Describes each provenance field that `changes` would set in `extra`, which an update cannot change. */
function describeProvenanceDefects(changes: ObservationChanges): string[] {
  return Object.keys(changes.extra ?? {})
    .filter((key) => PROVENANCE_FIELDS.has(key))
    .map((key) => `${key}: a provenance field cannot change`);
}

/** Applies `changes` to `observation`, or refuses a change that would remove a required field. */
function applyObservationChanges(
  observation: KbObservation,
  changes: ObservationChanges,
): KbWriteResult<KbObservation> {
  const removals = findRequiredRemovals(changes, REQUIRED_FIELDS);
  if (removals.length > 0) return refuse('invalid', removals);
  const { impact: _impact, ...withoutImpact } = observation;
  const base = 'impact' in changes ? withoutImpact : observation;
  return {
    ok: true,
    record: {
      ...base,
      ...(changes.title !== undefined && { title: changes.title }),
      ...(changes.body !== undefined && { body: changes.body }),
      ...(changes.tags !== undefined && { tags: changes.tags }),
      ...(changes.addressedBy !== undefined && { addressedBy: changes.addressedBy }),
      ...(changes.impact !== undefined && { impact: changes.impact }),
      extra: mergeExtra(observation.extra, changes.extra),
    },
  };
}

/**
 * The `extra` keys that name an observation's provenance, under the names of either layout's files: the memex names,
 * plus the legacy layout's `captured-at` and `recordType`.
 */
const PROVENANCE_FIELDS: ReadonlySet<string> = new Set([
  ...KB_MEMEX_OBSERVATION_PROVENANCE_FIELDS,
  'captured-at',
  'recordType',
]);

/** The changeable fields that an observation cannot lose. */
const REQUIRED_FIELDS = ['addressedBy', 'body', 'tags', 'title'] as const;

// endregion | Helpers
