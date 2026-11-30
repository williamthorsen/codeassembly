import { serializeJournal } from '@williamthorsen/readout-journal';
import { z } from 'zod';

import type { DocumentJournalRecord } from './journal-events.ts';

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
const optionalString = z.string().optional();

const stamp = { id: z.string(), at: z.string(), subjects: z.array(z.string()) };

const ENTRY_SCHEMA = z.discriminatedUnion('type', [
  z.object({
    ...stamp,
    type: z.literal('conversion-ended'),
    data: z.object({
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
  }),
  z.object({
    ...stamp,
    type: z.literal('conversion-started'),
    data: z.object({
      name: z.string(),
      conversionId: z.string(),
      connection: z.enum(['dev-server', 'free-service', 'own-account']),
      simulated: z.boolean(),
    }),
  }),
  z.object({
    ...stamp,
    type: z.literal('document-exported'),
    data: z.object({ name: z.string(), fileName: z.string() }),
  }),
  z.object({
    ...stamp,
    type: z.literal('document-imported'),
    data: z.object({
      name: z.string(),
      kind: z.enum(['prompt', 'prompt-logic']),
      replaced: z.boolean(),
      outcome: z.enum(['failed', 'stored']),
      detail: optionalString,
    }),
  }),
  z.object({
    ...stamp,
    type: z.literal('document-renamed'),
    data: z.object({
      from: z.string(),
      to: z.string(),
      outcome: z.enum(['failed', 'renamed']),
      detail: optionalString,
    }),
  }),
  z.object({
    ...stamp,
    type: z.literal('visualization-saved'),
    data: z.object({ name: z.string(), outcome: z.enum(['failed', 'stored']) }),
  }),
]);

/** Returns the entry that a stored value holds at its position, or `undefined` when it is not one. */
function readEntry(value: unknown, index: number): DocumentJournalRecord | undefined {
  const result = ENTRY_SCHEMA.safeParse(value);
  if (!result.success) return undefined;
  const entry: DocumentJournalRecord = result.data;
  if (entry.id !== `entry-${index + 1}` || Number.isNaN(Date.parse(entry.at))) return undefined;
  return entry;
}
// endregion | Helpers
