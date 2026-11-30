// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { DocumentJournalEvent } from '../journal-events.ts';
import { readStoredJournal } from '../journal-storage.ts';
import { useDocumentJournal } from '../useDocumentJournal.ts';

const KEY = 'test:journal';

afterEach(() => globalThis.localStorage.clear());

describe(useDocumentJournal, () => {
  it("keeps both tabs' entries when two pages record before either hears of the other's write", () => {
    const { result: first } = renderHook(() => useDocumentJournal({ storageKey: KEY }));
    const { result: second } = renderHook(() => useDocumentJournal({ storageKey: KEY }));

    act(() => first.current.record(exported('a')));
    act(() => second.current.record(exported('b')));
    act(() => first.current.record(exported('c')));

    expect(readStoredJournal(KEY).map(({ id, data }) => [id, 'name' in data ? data.name : undefined])).toEqual([
      ['entry-1', 'a'],
      ['entry-2', 'b'],
      ['entry-3', 'c'],
    ]);
  });

  it('shows the journal that another tab stored', () => {
    const { result: page } = renderHook(() => useDocumentJournal({ storageKey: KEY }));
    const { result: other } = renderHook(() => useDocumentJournal({ storageKey: KEY }));
    act(() => other.current.record(exported('a')));

    // A browser fires `storage` only in the tabs that did not write, and happy-dom does not fire it at all.
    act(() => {
      globalThis.dispatchEvent(new StorageEvent('storage', { key: KEY }));
    });

    expect(page.current.journal).toHaveLength(1);
  });

  it('ignores a write under another key', () => {
    const { result: page } = renderHook(() => useDocumentJournal({ storageKey: KEY }));
    const { result: other } = renderHook(() => useDocumentJournal({ storageKey: 'other:journal' }));
    act(() => other.current.record(exported('a')));

    act(() => {
      globalThis.dispatchEvent(new StorageEvent('storage', { key: 'other:journal' }));
    });

    expect(page.current.journal).toEqual([]);
  });

  it('records a conversion end once, and a repeated converted end as a saved visualization', () => {
    const { result } = renderHook(() => useDocumentJournal({ storageKey: KEY }));

    act(() => result.current.record(ended('not-saved')));
    act(() => result.current.record(ended('not-saved')));
    act(() => result.current.record(ended('converted')));

    expect(result.current.journal.map(({ type }) => type)).toEqual(['conversion-ended', 'visualization-saved']);
  });

  it('reads the journal that a previous load stored', () => {
    const { result: before, unmount } = renderHook(() => useDocumentJournal({ storageKey: KEY }));
    act(() => before.current.record(exported('a')));
    unmount();

    const { result } = renderHook(() => useDocumentJournal({ storageKey: KEY }));

    expect(result.current.journal).toHaveLength(1);
  });
});

// region | Helpers
/** Returns the event of a conversion of `review` with the id `conversion-1` that ended with the outcome. */
function ended(outcome: 'converted' | 'not-saved'): DocumentJournalEvent {
  return {
    type: 'conversion-ended',
    subjects: ['review'],
    data: { name: 'review', conversionId: 'conversion-1', outcome, simulated: false },
  };
}

/** Returns the event of a download of the named document. */
function exported(name: string): DocumentJournalEvent {
  return { type: 'document-exported', subjects: [name], data: { name, fileName: `${name}.prompt-logic.json` } };
}
// endregion | Helpers
