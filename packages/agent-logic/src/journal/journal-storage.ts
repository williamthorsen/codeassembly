import { type JournalEntryOf, serializeJournal } from '@williamthorsen/readout-journal';
import { z } from 'zod';

import type { DocumentJournalEvents, DocumentJournalRecord } from './journal-events.ts';

/**
 * Returns the readable entries of the journal stored in `localStorage` under the key, up to the first that is not,
 * since the journal numbers its entries by position and a gap would give the next entry a kept entry's id. An absent,
 * unparsable, or unreachable journal is empty.
 */
export function readStoredJournal(key: string): DocumentJournalRecord[] {
  let parsed: unknown;
  try {
    const stored = globalThis.localStorage.getItem(key);
    if (stored === null) return [];
    parsed = JSON.parse(stored);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const entries: DocumentJournalRecord[] = [];
  for (const [index, value] of parsed.entries()) {
    const entry = readEntry(value, index);
    if (entry === undefined) break;
    entries.push(entry);
  }
  return entries;
}

/**
 * Stores the journal in `localStorage` under the key, keeping it for this load alone when storage refuses the write.
 */
export function writeStoredJournal(key: string, journal: readonly DocumentJournalRecord[]): void {
  try {
    globalThis.localStorage.setItem(key, serializeJournal(journal));
  } catch {
    // A full or blocked storage must not stop the action that the entry records.
  }
}

// region | Helpers
/** True when `A` and `B` are the same type, optional properties included, and false otherwise. */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- comparing two generic signatures is what makes the check exact.
type IsExact<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/** Reads an entry's data under its stamp, returning the entry or `undefined` when the data does not match its type. */
type EntryReader<K extends keyof DocumentJournalEvents> = (
  stamp: EntryStamp,
  data: unknown,
) => JournalEntryOf<DocumentJournalEvents, K> | undefined;

/** The stamp and subjects that every stored entry holds. */
type EntryStamp = Pick<DocumentJournalRecord, 'at' | 'id' | 'subjects'>;

const optionalString = z.string().optional();

/**
 * Reads the data of each type of entry. The mapped type requires a reader for every event type, and `readerOf` requires
 * each schema's output to equal its event's data, so a schema that falls behind `DocumentJournalEvents` fails the
 * build. At run time, a missing event type or a mistyped field would make the reader drop the stored entry and every
 * later one, and a missing field would be stripped from every entry of its type, after which the next write loses it.
 */
const ENTRY_READERS: { [K in keyof DocumentJournalEvents]: EntryReader<K> } = {
  'conversion-ended': readerOf(
    'conversion-ended',
    z.object({
      name: z.string(),
      conversionId: optionalString,
      outcome: z.enum([
        'cancelled',
        'converted',
        'failed',
        'not-loaded',
        'not-saved',
        'not-started',
        'out-of-scope',
        'page-updated',
      ]),
      durationMs: z.number().optional(),
      charge: z
        .object({ payer: z.enum(['free-service', 'own-account']), basis: z.enum(['none', 'reservation', 'usage']) })
        .optional(),
      simulated: z.boolean(),
    }),
  ),
  'conversion-started': readerOf(
    'conversion-started',
    z.object({
      name: z.string(),
      conversionId: z.string(),
      connection: z.enum(['dev-server', 'free-service', 'own-account']),
      simulated: z.boolean(),
    }),
  ),
  'document-deleted': readerOf(
    'document-deleted',
    z.object({
      name: z.string(),
      outcome: z.enum(['deleted', 'failed']),
      filesKept: z.array(z.string()).optional(),
      detail: optionalString,
    }),
  ),
  'document-exported': readerOf('document-exported', z.object({ name: z.string(), fileName: z.string() })),
  'document-imported': readerOf(
    'document-imported',
    z.object({
      name: z.string(),
      kind: z.enum(['prompt', 'prompt-logic']),
      replaced: z.boolean(),
      outcome: z.enum(['failed', 'stored']),
      detail: optionalString,
    }),
  ),
  'document-renamed': readerOf(
    'document-renamed',
    z.object({ from: z.string(), to: z.string(), outcome: z.enum(['failed', 'renamed']), detail: optionalString }),
  ),
  'visualization-saved': readerOf(
    'visualization-saved',
    z.object({ name: z.string(), outcome: z.enum(['failed', 'stored']) }),
  ),
};

const STAMPED_ENTRY_SCHEMA = z.object({
  id: z.string(),
  at: z.string(),
  subjects: z.array(z.string()),
  type: z.enum(Object.keys(ENTRY_READERS)),
  data: z.unknown(),
});

/** Returns whether a value is a type of entry that the journal records. */
function isEntryType(value: string): value is keyof DocumentJournalEvents {
  return Object.hasOwn(ENTRY_READERS, value);
}

/** Returns the entry that a stored value holds at its position, or `undefined` when it is not one. */
function readEntry(value: unknown, index: number): DocumentJournalRecord | undefined {
  const result = STAMPED_ENTRY_SCHEMA.safeParse(value);
  if (!result.success) return undefined;
  const { id, at, subjects, type, data } = result.data;
  if (id !== `entry-${index + 1}` || Number.isNaN(Date.parse(at)) || !isEntryType(type)) return undefined;
  return ENTRY_READERS[type]({ id, at, subjects }, data);
}

/** Returns the reader of one type of entry, whose data schema's output must equal that event's data. */
function readerOf<K extends keyof DocumentJournalEvents, S extends z.ZodType<DocumentJournalEvents[K]>>(
  type: K,
  schema: S & (IsExact<z.output<S>, DocumentJournalEvents[K]> extends true ? unknown : never),
): EntryReader<K> {
  return (stamp, data) => {
    const result = schema.safeParse(data);
    return result.success ? { ...stamp, type, data: result.data } : undefined;
  };
}
// endregion | Helpers
