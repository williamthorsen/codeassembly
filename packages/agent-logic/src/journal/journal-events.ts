import type { EntryDraft, JournalEntry } from '@williamthorsen/readout-journal';

import type { Charge } from './charge.ts';

/** How a conversion that the page watched ended, or `not-started` when the client refused to start it. */
export type ConversionEndOutcome =
  'cancelled' | 'converted' | 'failed' | 'not-loaded' | 'not-saved' | 'not-started' | 'out-of-scope' | 'page-updated';

/** The connection on which a conversion ran: one that the page chose, or the dev server's agent. */
export type JournalConnection = 'dev-server' | 'free-service' | 'own-account';

/**
 * The data of each event that the document journal records once an action's outcome is known, keyed by the event's
 * type. A document is named by its document name, without `.md` or its prompt-logic suffix, and `detail` is the
 * sentence that the page announced for a failure. An app records only the events of the actions that it offers.
 */
export interface DocumentJournalEvents {
  /** A conversion ended, with its outcome and, when known, its duration and charge. */
  'conversion-ended': {
    name: string;
    conversionId?: string | undefined;
    outcome: ConversionEndOutcome;
    durationMs?: number | undefined;
    charge?: Charge | undefined;
    simulated: boolean;
  };
  /** A conversion started on a connection. */
  'conversion-started': { name: string; conversionId: string; connection: JournalConnection; simulated: boolean };
  /** A document was deleted; `filesKept` names each of its files that the store still holds. */
  'document-deleted': {
    name: string;
    outcome: 'deleted' | 'failed';
    filesKept?: string[] | undefined;
    detail?: string | undefined;
  };
  /** A prompt-logic file was downloaded. */
  'document-exported': { name: string; fileName: string };
  /** A prompt or a prompt-logic file was imported; `replaced` states that it replaced the stored document. */
  'document-imported': {
    name: string;
    kind: 'prompt' | 'prompt-logic';
    replaced: boolean;
    outcome: 'failed' | 'stored';
    detail?: string | undefined;
  };
  /** A document was renamed. */
  'document-renamed': { from: string; to: string; outcome: 'failed' | 'renamed'; detail?: string | undefined };
  /** A visualization was saved again, such as a converted chart whose first save failed. */
  'visualization-saved': { name: string; outcome: 'failed' | 'stored' };
}

/** An event as the page records it, before the journal numbers and stamps it. */
export type DocumentJournalEvent = EntryDraft<DocumentJournalEvents>;

/** An event as the journal holds it, numbered `entry-<n>` and stamped with its time. */
export type DocumentJournalRecord = JournalEntry<DocumentJournalEvents>;

/** Returns the single entry that a recorded event adds; the journal's state is empty, so the event is the action. */
export function deriveJournalEntries(_before: undefined, event: DocumentJournalEvent): DocumentJournalEvent[] {
  return [event];
}

/** Returns whether the journal already holds the end of the conversion with the id. */
export function hasRecordedEnd(journal: readonly DocumentJournalRecord[], conversionId: string): boolean {
  return journal.some((entry) => entry.type === 'conversion-ended' && entry.data.conversionId === conversionId);
}

/** Keeps the journal's empty state through every event; the journal alone records what happened. */
export function reduceJournalState(state: undefined): undefined {
  return state;
}
