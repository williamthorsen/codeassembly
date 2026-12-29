import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

import type { MemexRecord, StoreSet } from '@williamthorsen/memex';

import type { Finding } from '../types.ts';
import { isSourceRecord } from './memex-store-checks.ts';

/**
 * Reports, as errors, each record of the base that the working tree changed although `kb`'s writers never would:
 *
 * - `history.provenance-changed`: an observation whose provenance field differs from the base, or was added or
 *   removed.
 * - `history.source-changed`: a source whose frontmatter or document differs from the base.
 *
 * Records are matched by id, so a moved record is compared at its current path, and each base record is classified by
 * its own fields, so a record whose `record-type` changed is still compared. A record that the base lacks is new and a
 * record that the working tree lacks was deleted; neither is reported.
 */
export function findHistoryFindings(input: { root: string; current: StoreSet; base: StoreSet }): Finding[] {
  const { root, current, base } = input;
  return base.list().flatMap((baseRecord) => {
    const record = current.get(baseRecord.id);
    if (record === undefined) return [];
    if (baseRecord.fields['record-type'] === 'observation') return provenanceFindings(root, baseRecord, record);
    if (isSourceRecord(baseRecord)) return sourceFindings(root, baseRecord, record);
    return [];
  });
}

// region | Helpers

/**
 * The fields that record where and when an observation was captured. They match the memex names in the writers' own
 * protected set in `src/store/write-observation.ts`.
 */
const PROVENANCE_FIELDS = ['id', 'record-type', 'created-at', 'session', 'cwd', 'repo', 'harness'] as const;

/** Builds an error-severity finding on a record. */
function buildFinding(root: string, record: MemexRecord, rule: string, message: string): Finding {
  return { path: join(root, record.path), scope: 'note', rule, severity: 'error', message };
}

/** Reports an observation whose provenance fields differ from the base, naming them in the list's order. */
function provenanceFindings(root: string, baseRecord: MemexRecord, record: MemexRecord): Finding[] {
  const changed = PROVENANCE_FIELDS.filter(
    (field) => !isDeepStrictEqual(baseRecord.fields[field], record.fields[field]),
  );
  if (changed.length === 0) return [];
  return [
    buildFinding(
      root,
      record,
      'history.provenance-changed',
      `a provenance field changed since the base: ${changed.join(', ')}`,
    ),
  ];
}

/** Reports a source whose frontmatter or document differs from the base. */
function sourceFindings(root: string, baseRecord: MemexRecord, record: MemexRecord): Finding[] {
  if (isDeepStrictEqual(baseRecord.fields, record.fields) && baseRecord.body === record.body) return [];
  return [
    buildFinding(root, record, 'history.source-changed', 'a source record is immutable; it changed since the base'),
  ];
}

// endregion | Helpers
