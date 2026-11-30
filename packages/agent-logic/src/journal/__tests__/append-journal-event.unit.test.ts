import { describe, expect, it } from 'vitest';

import { appendJournalEvent } from '../append-journal-event.ts';
import type { DocumentJournalEvent, DocumentJournalRecord } from '../journal-events.ts';

const AT = Date.UTC(2026, 10, 30, 12);

describe(appendJournalEvent, () => {
  it('numbers each entry from the journal length and stamps it with the time', () => {
    const journal = appendAll(exported('a'), exported('b'));

    expect(journal.map(({ id, at }) => [id, at])).toEqual([
      ['entry-1', new Date(AT).toISOString()],
      ['entry-2', new Date(AT).toISOString()],
    ]);
  });

  it('drops a repeated end of a conversion that did not convert', () => {
    const journal = appendAll(ended('not-saved'));

    expect(appendJournalEvent(journal, ended('not-saved'), AT)).toBe(journal);
    expect(appendJournalEvent(journal, ended('failed'), AT)).toBe(journal);
  });

  it('records a repeated converted end as a saved visualization', () => {
    const journal = appendAll(ended('not-saved'), ended('converted'));

    expect(journal.map(({ type, data }) => [type, data])).toEqual([
      ['conversion-ended', ended('not-saved').data],
      ['visualization-saved', { name: 'review', outcome: 'stored' }],
    ]);
  });

  it('appends every end of a conversion that has no id', () => {
    const { data, ...rest } = ended('failed');
    const anonymous: DocumentJournalEvent = {
      ...rest,
      type: 'conversion-ended',
      data: { ...data, conversionId: undefined },
    };

    expect(appendAll(anonymous, anonymous)).toHaveLength(2);
  });
});

// region | Helpers
/** Returns the journal that appending the events in order produces. */
function appendAll(...events: DocumentJournalEvent[]): readonly DocumentJournalRecord[] {
  let journal: readonly DocumentJournalRecord[] = [];
  for (const event of events) journal = appendJournalEvent(journal, event, AT);
  return journal;
}

/** Returns the event of a conversion of `review` with the id `conversion-1` that ended with the outcome. */
function ended(outcome: 'converted' | 'failed' | 'not-saved') {
  return {
    type: 'conversion-ended',
    subjects: ['review'],
    data: { name: 'review', conversionId: 'conversion-1', outcome, simulated: false },
  } satisfies DocumentJournalEvent;
}

/** Returns the event of a download of the named document. */
function exported(name: string): DocumentJournalEvent {
  return { type: 'document-exported', subjects: [name], data: { name, fileName: `${name}.prompt-logic.json` } };
}
// endregion | Helpers
