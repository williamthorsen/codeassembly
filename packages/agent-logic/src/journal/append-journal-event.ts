import { createJournal, withJournal } from '@williamthorsen/readout-journal';

import {
  deriveJournalEntries,
  type DocumentJournalEvent,
  type DocumentJournalEvents,
  type DocumentJournalRecord,
  hasRecordedEnd,
  reduceJournalState,
} from './journal-events.ts';

/**
 * Returns the journal with the event appended at `at`, in epoch milliseconds. A conversion's end is recorded once: A
 * repeated end of a conversion that converted is recorded as a saved visualization, as when the page stores the chart
 * after a reload, and any other repeated end is dropped, returning the journal unchanged.
 */
export function appendJournalEvent(
  journal: readonly DocumentJournalRecord[],
  event: DocumentJournalEvent,
  at: number,
): readonly DocumentJournalRecord[] {
  const action = readRepeatedEnd(event, journal) ?? event;
  if (action === 'drop') return journal;
  return reduce(createJournal(undefined, journal), { action, at }).journal;
}

// region | Helpers
const reduce = withJournal<undefined, DocumentJournalEvent, DocumentJournalEvents>(
  reduceJournalState,
  deriveJournalEntries,
);

/**
 * Returns what to record in place of a conversion's end that the journal already holds: the save of a chart that this
 * end converted, or `drop`; `undefined` for any other event.
 */
function readRepeatedEnd(
  event: DocumentJournalEvent,
  journal: readonly DocumentJournalRecord[],
): DocumentJournalEvent | 'drop' | undefined {
  if (event.type !== 'conversion-ended') return undefined;
  const { conversionId, name, outcome } = event.data;
  if (conversionId === undefined || !hasRecordedEnd(journal, conversionId)) return undefined;
  if (outcome !== 'converted') return 'drop';
  return { type: 'visualization-saved', subjects: [name], data: { name, outcome: 'stored' } };
}
// endregion | Helpers
