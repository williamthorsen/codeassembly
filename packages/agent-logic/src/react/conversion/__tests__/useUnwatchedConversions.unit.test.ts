// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConversionOutcome } from '../../../client/create-conversion-client.ts';
import type { Charge } from '../../../journal/charge.ts';
import { DocumentJournalContext, type RecordJournalEvent } from '../../../journal/DocumentJournalContext.ts';
import type { ConversionRecord } from '../../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../../hooks/document-types.ts';
import type { ConversionReport } from '../conversion-report.ts';
import { type ConversionMemory, createConversionMemory } from '../create-conversion-memory.ts';
import {
  createFakeConversionClient,
  FAKE_ENDED_AT,
  FAKE_STARTED_AT,
  type FakeConversionClient,
} from '../test-utils/create-fake-conversion-client.ts';
import {
  CONVERSION_CHECK_INTERVAL_MS,
  type NamedChartWriter,
  useUnwatchedConversions,
} from '../useUnwatchedConversions.ts';

const CHARGE: Charge = { payer: 'own-account', basis: 'usage' };
const CHART_TEXT = '{"id":"review"}';
const STAMP: ConversionRecord = { startedAt: FAKE_STARTED_AT, endedAt: FAKE_ENDED_AT };
const STORE_FAILURE: LoadFailure = { kind: 'store', problems: [{ path: '', message: 'The store is full.' }] };
const STORAGE_KEY = 'test-app:conversion:';

describe(useUnwatchedConversions, () => {
  afterEach(() => {
    vi.useRealTimers();
    globalThis.localStorage.clear();
  });

  it('follows a remembered conversion while it runs, and finishes it once it ended without a chart', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeConversionClient();
    client.add('conversion-1', 'review.md');
    const { announce, memory, record, writeChart } = renderFollower({ client });
    await waitFor(() => expect(memory.isActive('review.md')).toBe(true));

    client.settle('conversion-1', {
      ok: true,
      conversion: { status: 'cancelled', id: 'conversion-1', name: 'review.md' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONVERSION_CHECK_INTERVAL_MS);
    });

    expect(memory.read('review.md')).toBeUndefined();
    expect(writeChart).not.toHaveBeenCalled();
    expect(announce).toHaveBeenCalledExactlyOnceWith('review: cancelled');
    expect(readEndOutcomes(record)).toEqual(['cancelled']);
  });

  it("writes the chart of a conversion that converted under the document's name, records it, and announces it", async () => {
    const client = createFakeConversionClient();
    settleDone(client);
    client.setCharge('conversion-1', CHARGE);

    const { announce, memory, record, writeChart } = renderFollower({ client });

    await waitFor(() => expect(memory.read('review.md')).toBeUndefined());
    expect(writeChart).toHaveBeenCalledExactlyOnceWith('review', CHART_TEXT, STAMP);
    expect(announce).toHaveBeenCalledExactlyOnceWith('Created a visualization of review.');
    expect(record).toHaveBeenCalledExactlyOnceWith({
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

  it('marks the record of the chart that a simulated conversion writes', async () => {
    const client = createFakeConversionClient();
    settleDone(client);

    const { memory, writeChart } = renderFollower({ client, simulated: true });

    await waitFor(() => expect(memory.read('review.md')).toBeUndefined());
    expect(writeChart).toHaveBeenCalledExactlyOnceWith('review', CHART_TEXT, { ...STAMP, simulated: true });
  });

  it('keeps a conversion whose chart the store refused as ended, announces it, and does not finish it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeConversionClient();
    settleDone(client);
    const writeChart = vi.fn<NamedChartWriter>().mockResolvedValue(STORE_FAILURE);

    const { announce, memory, record } = renderFollower({ client, writeChart });
    await waitFor(() => expect(memory.readStatus('review.md')).toBe('ended'));
    memory.reportStatus('notes.md', 'running');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONVERSION_CHECK_INTERVAL_MS);
    });

    expect(memory.read('review.md')).toBe('conversion-1');
    expect(writeChart).toHaveBeenCalledOnce();
    expect(announce).toHaveBeenCalledExactlyOnceWith('The chart of review was not saved.');
    expect(readEndOutcomes(record)).toEqual(['not-saved']);
  });

  it('leaves a conversion to a prompt view that opens while its read is pending', async () => {
    const client = createFakeConversionClient();
    settleDone(client);
    const pending = Promise.withResolvers<ConversionOutcome>();
    vi.spyOn(client, 'read').mockReturnValueOnce(pending.promise);

    const { memory, record, writeChart } = renderFollower({ client });
    memory.markWatched('review.md', true);
    await act(async () => {
      pending.resolve({ ok: true, conversion: { status: 'cancelled', id: 'conversion-1', name: 'review.md' } });
      await pending.promise;
    });

    expect(writeChart).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
    expect(memory.read('review.md')).toBe('conversion-1');
  });

  it('leaves a conversion that a prompt view follows, or that is being finished, alone', async () => {
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    const read = vi.spyOn(client, 'read');
    memory.markWatched('review.md', true);
    memory.remember('notes.md', 'conversion-2');
    memory.markFinishing('notes.md', true);

    renderFollower({ client, memory });
    // Let the hook's effect run its first check.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(read).not.toHaveBeenCalled();
  });

  it('forgets a remembered conversion that the client does not know', async () => {
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    memory.remember('review.md', 'conversion-1');

    renderFollower({ client: createFakeConversionClient(), memory });

    await waitFor(() => expect(memory.read('review.md')).toBeUndefined());
  });

  it('reads a conversion again after a failed read, and finishes it once it ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeConversionClient();
    settleDone(client);
    vi.spyOn(client, 'read').mockRejectedValueOnce(new Error('The server is restarting.'));

    const { memory, writeChart } = renderFollower({ client });
    await waitFor(() => expect(memory.readStatus('review.md')).toBe('unreadable'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONVERSION_CHECK_INTERVAL_MS);
    });

    await waitFor(() => expect(memory.read('review.md')).toBeUndefined());
    expect(writeChart).toHaveBeenCalledOnce();
  });

  it('records a conversion that the client cannot read as inactive, keeps its id, and records nothing', async () => {
    const client = createFakeConversionClient();
    vi.spyOn(client, 'read').mockRejectedValue(new Error('The server is down.'));

    const { memory, record } = renderFollower({ client });

    await waitFor(() => expect(memory.isActive('review.md')).toBe(false));
    expect(memory.read('review.md')).toBe('conversion-1');
    expect(record).not.toHaveBeenCalled();
  });
});

// region | Helpers
/** Returns the outcome of each `conversion-ended` event recorded. */
function readEndOutcomes(record: ReturnType<typeof vi.fn<RecordJournalEvent>>): string[] {
  const outcomes: string[] = [];
  for (const [event] of record.mock.calls) if (event.type === 'conversion-ended') outcomes.push(event.data.outcome);
  return outcomes;
}

/**
 * Renders the hook below a journal provider, with the conversion `conversion-1` of `review.md` remembered unless the
 * memory is supplied, and returns its spies.
 */
function renderFollower({
  client = createFakeConversionClient(),
  memory,
  writeChart = vi.fn<NamedChartWriter>().mockResolvedValue(undefined),
  simulated,
}: {
  client?: FakeConversionClient;
  memory?: ConversionMemory;
  writeChart?: ReturnType<typeof vi.fn<NamedChartWriter>>;
  simulated?: boolean;
} = {}) {
  const resolvedMemory = memory ?? rememberReview();
  const announce = vi.fn<(text: string) => void>();
  const record = vi.fn<RecordJournalEvent>();
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(DocumentJournalContext, { value: record }, children);
  }
  renderHook(
    () =>
      useUnwatchedConversions(client, {
        memory: resolvedMemory,
        writeChart,
        announce,
        describeReport: (base: string, report: ConversionReport) => `${base}: ${report.kind}`,
        simulated,
      }),
    { wrapper },
  );
  return { announce, client, memory: resolvedMemory, record, writeChart };
}

/** Returns a memory that remembers `conversion-1` for `review.md`. */
function rememberReview(): ConversionMemory {
  const memory = createConversionMemory({ storageKey: STORAGE_KEY });
  memory.remember('review.md', 'conversion-1');
  return memory;
}

/** Holds `conversion-1` as a conversion of `review.md` that converted. */
function settleDone(client: FakeConversionClient): void {
  client.add('conversion-1', 'review.md');
  client.settle('conversion-1', {
    ok: true,
    conversion: {
      status: 'done',
      id: 'conversion-1',
      name: 'review.md',
      result: { ok: true, text: CHART_TEXT },
      ...STAMP,
    },
  });
}
// endregion | Helpers
