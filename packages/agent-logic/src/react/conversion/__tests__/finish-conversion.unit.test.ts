// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { EndedConversionState } from '../../../conversion-protocol/conversion-schemas.ts';
import type { Charge } from '../../../journal/charge.ts';
import type { RecordJournalEvent } from '../../../journal/DocumentJournalContext.ts';
import type { ConversionRecord } from '../../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../../hooks/document-types.ts';
import type { ConversionReport } from '../conversion-report.ts';
import { type ConversionMemory, createConversionMemory } from '../create-conversion-memory.ts';
import { type ConversionFinishing, finishConversion } from '../finish-conversion.ts';
import { FAKE_ENDED_AT, FAKE_STARTED_AT } from '../test-utils/create-fake-conversion-client.ts';
import type { ChartWriter } from '../usePromptConversion.ts';

const CHARGE: Charge = { payer: 'own-account', basis: 'usage' };
const CHART_TEXT = '{"id":"review"}';
const STAMP: ConversionRecord = { startedAt: FAKE_STARTED_AT, endedAt: FAKE_ENDED_AT };
const SIMULATED_STAMP: ConversionRecord = { ...STAMP, simulated: true };
const STORE_FAILURE: LoadFailure = { kind: 'store', problems: [{ path: '', message: 'The store is full.' }] };
const STORAGE_KEY = 'test-app:conversion:';

describe(finishConversion, () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('writes the chart of a conversion that converted, records it with its measures, and forgets it', async () => {
    const { finishing, memory, record, writeChart } = setUp();
    const isFinishingDuringWrite: boolean[] = [];
    writeChart.mockImplementation(() => {
      isFinishingDuringWrite.push(memory.isFinishing('review.md'));
      return Promise.resolve(undefined);
    });

    const finished = await finishConversion(
      { kind: 'ended', id: 'conversion-1', conversion: done(), charge: CHARGE },
      finishing,
    );

    expect(finished).toEqual({ kind: 'written' });
    expect(writeChart).toHaveBeenCalledWith(CHART_TEXT, STAMP);
    expect(isFinishingDuringWrite).toEqual([true]);
    expect(memory.isFinishing('review.md')).toBe(false);
    expect(memory.read('review.md')).toBeUndefined();
    expect(record).toHaveBeenCalledWith({
      type: 'conversion-ended',
      subjects: ['review'],
      data: {
        name: 'review',
        conversionId: 'conversion-1',
        outcome: 'converted',
        durationMs: 83_000,
        charge: CHARGE,
        simulated: false,
      },
    });
  });

  it('keeps a conversion whose chart the store refused as ended, and records it as not saved', async () => {
    const { finishing, memory, record, writeChart } = setUp();
    writeChart.mockResolvedValue(STORE_FAILURE);

    const finished = await finishConversion({ kind: 'ended', id: 'conversion-1', conversion: done() }, finishing);

    expect(finished).toEqual({ kind: 'unsaved', text: CHART_TEXT, failure: STORE_FAILURE, record: STAMP });
    expect(memory.read('review.md')).toBe('conversion-1');
    expect(memory.readStatus('review.md')).toBe('ended');
    expect(memory.isFinishing('review.md')).toBe(false);
    expect(readEndOutcomes(record)).toEqual(['not-saved']);
  });

  it('announces and records a conversion that ended without a chart under its base, and forgets it', async () => {
    const { announce, finishing, memory, record, writeChart } = setUp({ base: 'draft' });
    const conversion: EndedConversionState = { status: 'cancelled', id: 'conversion-1', name: 'draft.md' };

    const finished = await finishConversion({ kind: 'ended', id: 'conversion-1', conversion }, finishing);

    expect(finished).toEqual({ kind: 'reported', report: { kind: 'cancelled' } });
    expect(writeChart).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledWith('draft: cancelled');
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ subjects: ['draft'] }));
    expect(readEndOutcomes(record)).toEqual(['cancelled']);
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('records a conversion that a page update stopped as page-updated, without a duration', async () => {
    const { finishing, record } = setUp({ isPageUpdate: () => true });
    const conversion: EndedConversionState = {
      status: 'failed',
      id: 'conversion-1',
      name: 'review.md',
      reason: 'The page was updated.',
      ...STAMP,
    };

    await finishConversion({ kind: 'ended', id: 'conversion-1', conversion, charge: CHARGE }, finishing);

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ outcome: 'page-updated', durationMs: undefined, charge: CHARGE }),
      }),
    );
  });

  it('announces and records a chart that does not load, and forgets the conversion', async () => {
    const { announce, finishing, memory, record, writeChart } = setUp();
    const problems = [{ path: 'states', message: 'The chart has no states.' }];
    writeChart.mockResolvedValue({ kind: 'invalid', problems });

    const finished = await finishConversion({ kind: 'ended', id: 'conversion-1', conversion: done() }, finishing);

    expect(finished).toEqual({
      kind: 'reported',
      report: { kind: 'not-loaded', problems, charge: undefined, durationMs: 83_000 },
    });
    expect(announce).toHaveBeenCalledWith('review: not-loaded');
    expect(readEndOutcomes(record)).toEqual(['not-loaded']);
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('writes the chart again for Save again, recording the save and not the end, without an announcement', async () => {
    const { announce, finishing, record, writeChart } = setUp();

    const finished = await finishConversion({ kind: 'save-again', text: CHART_TEXT, record: STAMP }, finishing);

    expect(finished).toEqual({ kind: 'written' });
    expect(writeChart).toHaveBeenCalledWith(CHART_TEXT, STAMP);
    expect(announce).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledExactlyOnceWith({
      type: 'visualization-saved',
      subjects: ['review'],
      data: { name: 'review', outcome: 'stored' },
    });
  });

  describe('when the conversion is simulated', () => {
    it('marks the record of the chart that it writes', async () => {
      const { finishing, writeChart } = setUp({ simulated: true });

      await finishConversion({ kind: 'ended', id: 'conversion-1', conversion: done() }, finishing);

      expect(writeChart).toHaveBeenCalledWith(CHART_TEXT, SIMULATED_STAMP);
    });

    it('keeps the mark on a chart that the store refused, for Save again', async () => {
      const { finishing, writeChart } = setUp({ simulated: true });
      writeChart.mockResolvedValue(STORE_FAILURE);

      const finished = await finishConversion({ kind: 'ended', id: 'conversion-1', conversion: done() }, finishing);

      expect(finished).toEqual({ kind: 'unsaved', text: CHART_TEXT, failure: STORE_FAILURE, record: SIMULATED_STAMP });
    });

    it('marks the record that Save again writes', async () => {
      const { finishing, writeChart } = setUp({ simulated: true });

      await finishConversion({ kind: 'save-again', text: CHART_TEXT, record: STAMP }, finishing);

      expect(writeChart).toHaveBeenCalledWith(CHART_TEXT, SIMULATED_STAMP);
    });
  });
});

// region | Helpers
/** Returns a conversion that converted, from `FAKE_STARTED_AT` to `FAKE_ENDED_AT`. */
function done(): EndedConversionState {
  return { status: 'done', id: 'conversion-1', name: 'review.md', result: { ok: true, text: CHART_TEXT }, ...STAMP };
}

/** Returns the outcome of each `conversion-ended` event recorded. */
function readEndOutcomes(record: ReturnType<typeof vi.fn<RecordJournalEvent>>): string[] {
  const outcomes: string[] = [];
  for (const [event] of record.mock.calls) if (event.type === 'conversion-ended') outcomes.push(event.data.outcome);
  return outcomes;
}

/** Remembers a conversion of `review.md` and returns the finishing options of its document, with their spies. */
function setUp(overrides: Partial<ConversionFinishing> = {}): {
  announce: ReturnType<typeof vi.fn<(text: string) => void>>;
  finishing: ConversionFinishing;
  memory: ConversionMemory;
  record: ReturnType<typeof vi.fn<RecordJournalEvent>>;
  writeChart: ReturnType<typeof vi.fn<ChartWriter>>;
} {
  const memory = createConversionMemory({ storageKey: STORAGE_KEY });
  memory.remember('review.md', 'conversion-1');
  const announce = vi.fn<(text: string) => void>();
  const record = vi.fn<RecordJournalEvent>();
  const writeChart = vi.fn<ChartWriter>().mockResolvedValue(undefined);
  const finishing: ConversionFinishing = {
    memory,
    promptFileName: 'review.md',
    name: 'review',
    writeChart,
    announce,
    describeReport: (base: string, report: ConversionReport) => `${base}: ${report.kind}`,
    record,
    simulated: false,
    ...overrides,
  };
  return { announce, finishing, memory, record, writeChart };
}
// endregion | Helpers
