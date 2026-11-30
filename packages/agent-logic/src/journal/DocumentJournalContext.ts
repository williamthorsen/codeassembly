import { createContext, useContext } from 'react';

import type { DocumentJournalEvent } from './journal-events.ts';

/** Records an event in the page's journal once the action's outcome is known. */
export type RecordJournalEvent = (event: DocumentJournalEvent) => void;

/** Carries the page's journal recorder to the views below its provider; outside a provider, recording does nothing. */
export const DocumentJournalContext = createContext<RecordJournalEvent>(() => {});

/** Returns the recorder of the page's journal. */
export function useRecordJournalEvent(): RecordJournalEvent {
  return useContext(DocumentJournalContext);
}
