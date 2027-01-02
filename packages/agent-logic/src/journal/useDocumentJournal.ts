import { useCallback, useEffect, useRef, useState } from 'react';

import { appendJournalEvent } from './append-journal-event.ts';
import type { RecordJournalEvent } from './DocumentJournalContext.ts';
import type { DocumentJournalRecord } from './journal-events.ts';
import { readStoredJournal, writeStoredJournal } from './journal-storage.ts';

/** The page's journal and the function that records an event in it. */
export interface DocumentJournal {
  journal: readonly DocumentJournalRecord[];
  record: RecordJournalEvent;
}

/** The options of `useDocumentJournal`. */
export interface DocumentJournalOptions {
  /** The `localStorage` key under which the app keeps the journal across tabs and sessions. */
  storageKey: string;
}

/**
 * Holds the page's journal, kept in `localStorage` and shared by every tab: An event is appended to the journal as
 * stored when it is recorded, per `appendJournalEvent`, and a write by another tab replaces the journal shown here.
 */
export function useDocumentJournal({ storageKey }: DocumentJournalOptions): DocumentJournal {
  const [journal, setJournal] = useState<readonly DocumentJournalRecord[]>(() => readStoredJournal(storageKey));
  const latestRef = useRef(journal);

  useEffect(() => {
    latestRef.current = journal;
  }, [journal]);

  useEffect(() => {
    function handleStorage(event: StorageEvent): void {
      if (event.key === storageKey || event.key === null) setJournal(readStoredJournal(storageKey));
    }
    globalThis.addEventListener('storage', handleStorage);
    return () => globalThis.removeEventListener('storage', handleStorage);
  }, [storageKey]);

  const record = useCallback<RecordJournalEvent>(
    (event) => {
      const base = readJournalBase(storageKey, latestRef.current);
      const next = appendJournalEvent(base, event, Date.now());
      if (next === base) return;
      writeStoredJournal(storageKey, next);
      latestRef.current = next;
      setJournal(next);
    },
    [storageKey],
  );

  return { journal, record };
}

// region | Helpers
/**
 * Returns the journal to which an event is appended: the stored one, which includes every tab's entries, unless it
 * holds fewer entries than this tab shows, as when storage is unavailable and every read comes back empty.
 */
function readJournalBase(
  storageKey: string,
  shown: readonly DocumentJournalRecord[],
): readonly DocumentJournalRecord[] {
  const stored = readStoredJournal(storageKey);
  return stored.length >= shown.length ? stored : shown;
}
// endregion | Helpers
