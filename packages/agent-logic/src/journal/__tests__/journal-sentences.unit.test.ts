import { type JournalEntryOf, renderEntry } from '@williamthorsen/readout-journal';
import { describe, expect, it } from 'vitest';

import type { DocumentJournalEvents } from '../journal-events.ts';
import { DOCUMENT_JOURNAL_SENTENCES, type EntrySentence } from '../journal-sentences.ts';

const STAMP = { id: 'entry-1', at: '2026-11-25T12:00:00.000Z', subjects: ['review'] };

describe('the sentence of an entry', () => {
  it.each([
    ['converted', 'Created a visualization of review in 1 min, 5 sec.', undefined],
    ['failed', 'Creating the visualization of review failed after 1 min, 5 sec.', 'danger'],
    ['cancelled', 'Creating the visualization of review was cancelled after 1 min, 5 sec.', 'information'],
    ['out-of-scope', 'Creating the visualization of review was refused as out of scope after 1 min, 5 sec.', 'warning'],
    ['not-loaded', 'Created a visualization of review, but the chart did not load.', 'danger'],
    ['not-saved', 'Created a visualization of review, but it was not saved.', 'danger'],
    ['not-started', 'Creating the visualization of review did not start.', 'danger'],
    ['page-updated', 'Creating the visualization of review stopped when the page was updated.', 'warning'],
  ] as const)('states a conversion that ended as %s, marked by its severity', (outcome, text, severity) => {
    expect(describeEnded({ outcome, durationMs: 65_000 })).toEqual({ text, severity });
  });

  it('omits the duration that the conversion did not record, and reads a duration under a second as 0 sec', () => {
    expect(describeEnded({ outcome: 'failed' }).text).toBe('Creating the visualization of review failed.');
    expect(describeEnded({ outcome: 'converted', durationMs: 400 }).text).toBe(
      'Created a visualization of review in 0 sec.',
    );
  });

  it("states a conversion's charge after its outcome, and marks a simulated conversion", () => {
    const { text } = describeEnded({
      outcome: 'cancelled',
      durationMs: 3000,
      charge: { payer: 'free-service', basis: 'reservation' },
      simulated: true,
    });

    expect(text).toBe(
      "Creating the visualization of review was cancelled after 3 sec. The free service's balance was charged for a full visualization. (simulation)",
    );
  });

  it.each([
    [{ payer: 'free-service', basis: 'none' }, 'Nothing was charged.'],
    [{ payer: 'free-service', basis: 'usage' }, "The free service's balance was charged for what the attempt used."],
    [{ payer: 'own-account', basis: 'usage' }, 'Your provider charges for the tokens that the attempt used.'],
  ] as const)('states the charge %o', (charge, sentence) => {
    expect(describeEnded({ outcome: 'converted', charge }).text).toBe(`Created a visualization of review. ${sentence}`);
  });

  it.each([
    ['dev-server', false, 'Started creating a visualization of review on the dev server'],
    ['free-service', false, 'Started creating a visualization of review on the free service'],
    ['own-account', true, 'Started creating a visualization of review on your own account (simulation)'],
  ] as const)('names the connection %s on which a conversion started', (connection, simulated, text) => {
    const entry: JournalEntryOf<DocumentJournalEvents, 'conversion-started'> = {
      ...STAMP,
      type: 'conversion-started',
      data: { name: 'review', conversionId: 'conversion-1', connection, simulated },
    };

    expect(renderEntry(entry, DOCUMENT_JOURNAL_SENTENCES)).toEqual({ text, severity: undefined });
  });

  it('names a document that an import replaced, and the failure of one that the store refused', () => {
    const imported = (data: DocumentJournalEvents['document-imported']): EntrySentence =>
      renderEntry({ ...STAMP, type: 'document-imported', data }, DOCUMENT_JOURNAL_SENTENCES);

    expect(imported({ name: 'review', kind: 'prompt', replaced: true, outcome: 'stored' })).toEqual({
      text: 'Imported prompt review, replacing the stored document',
      severity: undefined,
    });
    expect(imported({ name: 'review', kind: 'prompt-logic', replaced: false, outcome: 'stored' }).text).toBe(
      'Imported prompt-logic file review',
    );
    expect(
      imported({ name: 'review', kind: 'prompt-logic', replaced: false, outcome: 'failed', detail: 'Disk full.' }),
    ).toEqual({ text: 'Did not import review: Disk full.', severity: 'danger' });
  });

  it('states a deletion, one whose files the store partly kept, and its failure, each marked by its severity', () => {
    const deleted = (data: DocumentJournalEvents['document-deleted']): EntrySentence =>
      renderEntry({ ...STAMP, type: 'document-deleted', data }, DOCUMENT_JOURNAL_SENTENCES);

    expect(deleted({ name: 'review', outcome: 'deleted', filesKept: [] })).toEqual({
      text: 'Deleted review',
      severity: undefined,
    });
    expect(deleted({ name: 'review', outcome: 'deleted' }).text).toBe('Deleted review');
    expect(
      deleted({ name: 'review', outcome: 'deleted', filesKept: ['review.md', 'review.prompt-logic.json'] }),
    ).toEqual({
      text: 'Deleted review, but the store kept review.md and review.prompt-logic.json',
      severity: 'warning',
    });
    expect(deleted({ name: 'review', outcome: 'failed', detail: 'review is not stored.' })).toEqual({
      text: 'Did not delete review: review is not stored.',
      severity: 'danger',
    });
    expect(deleted({ name: 'review', outcome: 'failed' }).text).toBe('Did not delete review');
  });

  it('states a rename, its failure, and a download', () => {
    const renamed = (data: DocumentJournalEvents['document-renamed']): EntrySentence =>
      renderEntry({ ...STAMP, type: 'document-renamed', data }, DOCUMENT_JOURNAL_SENTENCES);

    expect(renamed({ from: 'review', to: 'audit', outcome: 'renamed' })).toEqual({
      text: 'Renamed review to audit',
      severity: undefined,
    });
    expect(renamed({ from: 'review', to: 'audit', outcome: 'failed', detail: 'The name is in use.' })).toEqual({
      text: 'Did not rename review: The name is in use.',
      severity: 'danger',
    });
    expect(
      renderEntry(
        { ...STAMP, type: 'document-exported', data: { name: 'audit', fileName: 'audit.prompt-logic.json' } },
        DOCUMENT_JOURNAL_SENTENCES,
      ).text,
    ).toBe('Downloaded audit.prompt-logic.json');
  });

  it('states a saved visualization and its failure', () => {
    const saved = (outcome: 'failed' | 'stored'): EntrySentence =>
      renderEntry(
        { ...STAMP, type: 'visualization-saved', data: { name: 'review', outcome } },
        DOCUMENT_JOURNAL_SENTENCES,
      );

    expect(saved('stored')).toEqual({ text: 'Saved the visualization of review', severity: undefined });
    expect(saved('failed')).toEqual({ text: 'Did not save the visualization of review', severity: 'danger' });
  });
});

// region | Helpers
/** Returns the sentence of a conversion's end in the document `review`, with the data given. */
function describeEnded(
  data: Partial<DocumentJournalEvents['conversion-ended']> & Pick<DocumentJournalEvents['conversion-ended'], 'outcome'>,
): EntrySentence {
  return renderEntry(
    { ...STAMP, type: 'conversion-ended', data: { name: 'review', simulated: false, ...data } },
    DOCUMENT_JOURNAL_SENTENCES,
  );
}
// endregion | Helpers
