// @vitest-environment happy-dom
import { renderEntry } from '@williamthorsen/readout-journal';
import { afterEach, describe, expect, it } from 'vitest';

import { appendJournalEvent } from '../append-journal-event.ts';
import type { DocumentJournalEvent, DocumentJournalRecord } from '../journal-events.ts';
import { DOCUMENT_JOURNAL_SENTENCES } from '../journal-sentences.ts';
import { readStoredJournal, writeStoredJournal } from '../journal-storage.ts';

const KEY = 'test:journal';

const ENDED: DocumentJournalEvent = {
  type: 'conversion-ended',
  subjects: ['review'],
  data: {
    name: 'review',
    conversionId: 'conversion-1',
    outcome: 'failed',
    durationMs: 12_000,
    charge: { payer: 'free-service', basis: 'reservation' },
    simulated: false,
  },
};

const EXPORTED: DocumentJournalEvent = {
  type: 'document-exported',
  subjects: ['review'],
  data: { name: 'review', fileName: 'review.prompt-logic.json' },
};

const EVENTS: DocumentJournalEvent[] = [
  ENDED,
  {
    type: 'conversion-started',
    subjects: ['review'],
    data: { name: 'review', conversionId: 'conversion-2', connection: 'own-account', simulated: true },
  },
  {
    type: 'document-deleted',
    subjects: ['draft'],
    data: { name: 'draft', outcome: 'deleted', filesKept: ['draft.prompt-logic.json'] },
  },
  EXPORTED,
  {
    type: 'document-imported',
    subjects: ['review'],
    data: { name: 'review', kind: 'prompt', replaced: true, outcome: 'failed', detail: 'Disk full.' },
  },
  { type: 'document-renamed', subjects: ['review'], data: { from: 'review', to: 'audit', outcome: 'renamed' } },
  { type: 'visualization-saved', subjects: ['audit'], data: { name: 'audit', outcome: 'stored' } },
];

describe('the stored journal', () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('reads back the entries of every type that it wrote', () => {
    const journal = recordEvents(...EVENTS);
    writeStoredJournal(KEY, journal);

    expect(readStoredJournal(KEY)).toEqual(journal);
  });

  it('reads a journal stored as plain JSON, ignoring fields that it does not know', () => {
    const stored = [
      {
        id: 'entry-1',
        at: '2026-11-25T12:00:00.000Z',
        type: 'document-exported',
        subjects: ['review'],
        data: { name: 'review', fileName: 'review.prompt-logic.json', extra: true },
      },
    ];
    globalThis.localStorage.setItem(KEY, JSON.stringify(stored));

    expect(readStoredJournal(KEY)).toEqual([
      { ...stored[0], data: { name: 'review', fileName: 'review.prompt-logic.json' } },
    ]);
  });

  it('renders an entry stored before the sentences were reworded in their current wording', () => {
    const stored = [
      {
        id: 'entry-1',
        at: '2026-11-25T12:00:00.000Z',
        type: 'conversion-ended',
        subjects: ['review'],
        data: {
          name: 'review',
          conversionId: 'conversion-1',
          outcome: 'converted',
          durationMs: 5000,
          simulated: false,
        },
      },
    ];
    globalThis.localStorage.setItem(KEY, JSON.stringify(stored));

    const [entry] = readStoredJournal(KEY);
    expect(entry && renderEntry(entry, DOCUMENT_JOURNAL_SENTENCES).text).toBe(
      'Created a visualization of review in 5 sec.',
    );
  });

  it('is empty when nothing is stored, or the stored text is not a journal', () => {
    expect(readStoredJournal(KEY)).toEqual([]);

    globalThis.localStorage.setItem(KEY, '{not json');
    expect(readStoredJournal(KEY)).toEqual([]);

    globalThis.localStorage.setItem(KEY, '{"entries":[]}');
    expect(readStoredJournal(KEY)).toEqual([]);
  });

  it('keeps the entries before an unreadable one, so that the next entry continues their numbering', () => {
    const [first, second, third] = recordEvents(EXPORTED, ENDED, EXPORTED);
    const stored = [first, { ...second, data: { ...second?.data, outcome: 'exploded' } }, third];
    globalThis.localStorage.setItem(KEY, JSON.stringify(stored));

    const restored = readStoredJournal(KEY);
    const next = appendJournalEvent(restored, EXPORTED, Date.UTC(2026, 10, 25));

    expect(restored).toEqual([first]);
    expect(next.map((entry) => entry.id)).toEqual(['entry-1', 'entry-2']);
  });

  it('stops at an entry numbered out of place, or stamped with an unreadable time', () => {
    const [first, second] = recordEvents(EXPORTED, EXPORTED);

    globalThis.localStorage.setItem(KEY, JSON.stringify([first, { ...second, id: 'entry-5' }]));
    expect(readStoredJournal(KEY)).toEqual([first]);

    globalThis.localStorage.setItem(KEY, JSON.stringify([first, { ...second, at: 'yesterday' }]));
    expect(readStoredJournal(KEY)).toEqual([first]);
  });
});

// region | Helpers
/** Returns the journal that recording the events in order produces. */
function recordEvents(...events: DocumentJournalEvent[]): DocumentJournalRecord[] {
  let journal: readonly DocumentJournalRecord[] = [];
  for (const [index, event] of events.entries()) {
    journal = appendJournalEvent(journal, event, Date.UTC(2026, 10, 25, 12, index));
  }
  return [...journal];
}
// endregion | Helpers
