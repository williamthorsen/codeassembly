// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ConversionOutcome } from '../../../client/create-conversion-client.ts';
import type { EndedConversionState } from '../../../conversion-protocol/conversion-schemas.ts';
import { DocumentJournalContext, type RecordJournalEvent } from '../../../journal/DocumentJournalContext.ts';
import type { ConversionRecord } from '../../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../../hooks/document-types.ts';
import type { PromptDocument } from '../../prompt-kind/prompt-kind.ts';
import type { ConversionReport } from '../conversion-report.ts';
import { type ConversionMemory, createConversionMemory } from '../create-conversion-memory.ts';
import {
  createFakeConversionClient,
  FAKE_ENDED_AT,
  FAKE_STARTED_AT,
  type FakeConversionClient,
} from '../test-utils/create-fake-conversion-client.ts';
import { type ChartWriter, usePromptConversion } from '../usePromptConversion.ts';
import { type NamedChartWriter, useUnwatchedConversions } from '../useUnwatchedConversions.ts';

const PROMPT: PromptDocument = {
  kind: 'prompt',
  key: 1,
  name: 'review',
  fileName: 'review.md',
  text: '# Review\n\nRead the diff.\n',
};
const CHART_TEXT = '{"id":"review"}';
const EARLIER_STARTED_AT = '2025-12-31T23:58:00.000Z';
const STAMP: ConversionRecord = { startedAt: FAKE_STARTED_AT, endedAt: FAKE_ENDED_AT };
const STORE_FAILURE: LoadFailure = {
  kind: 'store',
  problems: [{ path: '', message: 'The store could not be reached.' }],
};
const STORAGE_KEY = 'test-app:conversion:';
const PAGE_UPDATED_REASON = 'The page was updated.';

describe(usePromptConversion, () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it("starts the conversion under the document's name, remembers it, and announces it", async () => {
    const { client, memory, result, announce } = renderConversion();

    act(() => result.current.convert());

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'running', base: 'review', startedAt: FAKE_STARTED_AT }),
    );
    expect(client.starts).toEqual([{ prompt: PROMPT.text, name: 'review.md' }]);
    expect(memory.read('review.md')).toBe('conversion-1');
    expect(announce).toHaveBeenCalledWith('Creating a visualization of review.');
  });

  it('reads the conversion as active while its start request runs, and inactive once the start fails', async () => {
    const { client, memory, result } = renderConversion();
    client.startFailure = failedOutcome('The prompt is too long.');
    const start = client.start.bind(client);
    const { promise: gate, resolve: release } = Promise.withResolvers<undefined>();
    vi.spyOn(client, 'start').mockImplementation(async (request) => {
      await gate;
      return start(request);
    });

    act(() => result.current.convert());
    expect(memory.isActive('review.md')).toBe(true);

    act(() => release(undefined));
    await waitFor(() => expect(result.current.state).toEqual(failedReport('The prompt is too long.')));
    expect(memory.isActive('review.md')).toBe(false);
  });

  it('reports a start that fails', async () => {
    const { client, memory, result, announce } = renderConversion();
    client.startFailure = failedOutcome('The prompt is too long.');

    act(() => result.current.convert());

    await waitFor(() => expect(result.current.state).toEqual(failedReport('The prompt is too long.')));
    expect(announce).toHaveBeenCalledWith('Creating the visualization of review failed.');
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('reports a start request that rejects as a failed start', async () => {
    const { client, memory, result, announce, record } = renderConversion();
    vi.spyOn(client, 'start').mockRejectedValue(new Error('The network is down.'));

    act(() => result.current.convert());

    await waitFor(() => expect(result.current.state).toEqual(failedReport('The network is down.')));
    expect(announce).toHaveBeenCalledWith('Creating the visualization of review failed.');
    expect(memory.isActive('review.md')).toBe(false);
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'conversion-ended', data: expect.objectContaining({ outcome: 'not-started' }) }),
    );
  });

  it('reports a watch that rejects as a failed read, and keeps the conversion for a reload', async () => {
    const { client, memory, result } = renderConversion();
    // eslint-disable-next-line require-yield -- the watch rejects before it yields.
    vi.spyOn(client, 'watch').mockImplementation(async function* () {
      await Promise.resolve();
      throw new Error('The network is down.');
    });

    act(() => result.current.convert());

    await waitFor(() => expect(result.current.state).toEqual(failedReport('The network is down.')));
    expect(memory.read('review.md')).toBe('conversion-1');
  });

  it('keeps following a conversion whose cancel request rejects, and announces why', async () => {
    const { client, result, announce } = await renderRunning();
    vi.spyOn(client, 'cancel').mockRejectedValue(new Error('The network is down.'));

    act(() => result.current.cancel());

    await waitFor(() =>
      expect(announce).toHaveBeenLastCalledWith(
        'Creating the visualization of review was not cancelled. The network is down.',
      ),
    );
    expect(result.current.state).toEqual({ status: 'running', base: 'review', startedAt: FAKE_STARTED_AT });
  });

  it('writes a loaded conversion as the chart and forgets it', async () => {
    const { client, memory, result, onLoaded } = await renderRunning();

    act(() => client.settle('conversion-1', doneOutcome('review')));

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(onLoaded).toHaveBeenCalledWith(CHART_TEXT, undefined);
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('records the start and the end of a conversion in the journal', async () => {
    const { client, result, record } = await renderRunning();

    act(() => client.settle('conversion-1', doneOutcome('review', STAMP)));

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(record.mock.calls.map(([event]) => event)).toEqual([
      {
        type: 'conversion-started',
        subjects: ['review'],
        data: { name: 'review', conversionId: 'conversion-1', connection: 'dev-server', simulated: false },
      },
      {
        type: 'conversion-ended',
        subjects: ['review'],
        data: {
          name: 'review',
          conversionId: 'conversion-1',
          outcome: 'converted',
          durationMs: 83_000,
          simulated: false,
        },
      },
    ]);
  });

  it("passes the conversion's record with a loaded chart, and keeps it for Save again", async () => {
    const { client, result, onLoaded, record } = await renderRunning({ failures: [STORE_FAILURE] });

    act(() => client.settle('conversion-1', doneOutcome('review', STAMP)));
    await waitFor(() => expect(result.current.state.status).toBe('unsaved'));
    act(() => result.current.retry());

    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(2));
    expect(onLoaded.mock.calls).toEqual([
      [CHART_TEXT, STAMP],
      [CHART_TEXT, STAMP],
    ]);
    await waitFor(() =>
      expect(record).toHaveBeenLastCalledWith({
        type: 'visualization-saved',
        subjects: ['review'],
        data: { name: 'review', outcome: 'stored' },
      }),
    );
  });

  it('marks the record of a simulated conversion, and keeps the mark for Save again', async () => {
    const { client, result, onLoaded } = await renderRunning({ failures: [STORE_FAILURE], simulated: true });

    act(() => client.settle('conversion-1', doneOutcome('review', STAMP)));
    await waitFor(() => expect(result.current.state.status).toBe('unsaved'));
    act(() => result.current.retry());

    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(2));
    expect(onLoaded.mock.calls).toEqual([
      [CHART_TEXT, { ...STAMP, simulated: true }],
      [CHART_TEXT, { ...STAMP, simulated: true }],
    ]);
  });

  it('saves again after the store failed, and stays unsaved while it fails', async () => {
    const { client, result, onLoaded } = await renderRunning({ failures: [STORE_FAILURE, STORE_FAILURE] });
    act(() => client.settle('conversion-1', doneOutcome('review')));
    await waitFor(() => expect(result.current.state.status).toBe('unsaved'));

    act(() => result.current.retry());

    await waitFor(() => expect(onLoaded).toHaveBeenCalledTimes(2));
    expect(onLoaded).toHaveBeenLastCalledWith(CHART_TEXT, undefined);
    expect(result.current.state).toMatchObject({ status: 'unsaved', failure: STORE_FAILURE });
  });

  it('reports a converted text that does not load, with the charge and duration of its run, and forgets it', async () => {
    const invalid: LoadFailure = { kind: 'invalid', problems: [{ path: 'states', message: 'Required.' }] };
    const { client, memory, result, announce } = await renderRunning({ failures: [invalid] });
    client.setCharge('conversion-1', { payer: 'free-service', basis: 'usage' });

    act(() => client.settle('conversion-1', doneOutcome('review', STAMP)));

    await waitFor(() =>
      expect(result.current.state).toEqual({
        status: 'idle',
        report: {
          kind: 'not-loaded',
          problems: invalid.problems,
          charge: { payer: 'free-service', basis: 'usage' },
          durationMs: 83_000,
        },
      }),
    );
    expect(announce).toHaveBeenLastCalledWith('review: not-loaded');
    expect(memory.read('review.md')).toBeUndefined();
  });

  it.each([
    [
      'its problems',
      {
        status: 'done',
        id: 'conversion-1',
        name: 'review.md',
        result: { ok: false, problems: [{ path: '', message: 'No states.' }] },
      },
      { kind: 'not-loaded', problems: [{ path: '', message: 'No states.' }] },
    ],
    [
      'its failed reason',
      { status: 'failed', id: 'conversion-1', name: 'review.md', reason: 'The agent timed out.' },
      { kind: 'failed', problems: [{ path: '', message: 'The agent timed out.' }] },
    ],
    [
      'its out-of-scope reason',
      {
        status: 'done',
        id: 'conversion-1',
        name: 'review.md',
        result: { ok: false, outOfScope: { reason: 'Not a flow.' } },
      },
      { kind: 'out-of-scope', reason: 'Not a flow.' },
    ],
    ['its cancellation', { status: 'cancelled', id: 'conversion-1', name: 'review.md' }, { kind: 'cancelled' }],
  ] satisfies [string, EndedConversionState, ConversionReport][])(
    'reports a conversion that ended without a chart by %s, and forgets it',
    async (_, conversion, report) => {
      const { client, memory, result, announce, onLoaded } = await renderRunning();

      act(() => client.settle('conversion-1', { ok: true, conversion }));

      await waitFor(() => expect(result.current.state).toEqual({ status: 'idle', report }));
      expect(announce).toHaveBeenCalledWith(`review: ${report.kind}`);
      expect(onLoaded).not.toHaveBeenCalled();
      expect(memory.read('review.md')).toBeUndefined();
    },
  );

  it('returns to the form without a report when the server no longer holds the conversion', async () => {
    const { client, memory, result } = await renderRunning();

    act(() => client.settle('conversion-1', notFoundOutcome()));

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('reports a watch that fails, and keeps the conversion for a reload', async () => {
    const { client, memory, result } = await renderRunning();

    act(() => client.settle('conversion-1', failedOutcome('The server answered 500.')));

    await waitFor(() => expect(result.current.state).toEqual(failedReport('The server answered 500.')));
    expect(memory.read('review.md')).toBe('conversion-1');
  });

  it('journals a failed conversion that the app reads as a page update as page-updated, without its duration', async () => {
    const { client, result, record } = await renderRunning({ isPageUpdate: isPageUpdateReport });
    client.setCharge('conversion-1', { payer: 'free-service', basis: 'usage' });

    act(() => client.settle('conversion-1', failedEndedOutcome(PAGE_UPDATED_REASON)));

    await waitFor(() => expect(result.current.state).toMatchObject(failedReport(PAGE_UPDATED_REASON)));
    expect(record).toHaveBeenLastCalledWith({
      type: 'conversion-ended',
      subjects: ['review'],
      data: {
        name: 'review',
        conversionId: 'conversion-1',
        outcome: 'page-updated',
        charge: { payer: 'free-service', basis: 'usage' },
        simulated: false,
      },
    });
  });

  it.each([
    ['without isPageUpdate', undefined],
    ['when isPageUpdate does not match', isPageUpdateReport],
  ])('journals a failed conversion as failed, with its duration, %s', async (_, isPageUpdate) => {
    const { client, result, record } = await renderRunning({ isPageUpdate });

    act(() => client.settle('conversion-1', failedEndedOutcome('The agent timed out.')));

    await waitFor(() => expect(result.current.state).toMatchObject(failedReport('The agent timed out.')));
    expect(record).toHaveBeenLastCalledWith({
      type: 'conversion-ended',
      subjects: ['review'],
      data: { name: 'review', conversionId: 'conversion-1', outcome: 'failed', durationMs: 83_000, simulated: false },
    });
  });

  it('journals a start that the app reads as a page update as page-updated', async () => {
    const { client, result, record } = renderConversion({ isPageUpdate: isPageUpdateReport });
    client.startFailure = failedOutcome(PAGE_UPDATED_REASON);

    act(() => result.current.convert());

    await waitFor(() => expect(result.current.state).toEqual(failedReport(PAGE_UPDATED_REASON)));
    expect(record).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ outcome: 'page-updated' }) }),
    );
  });

  it('journals a watch failure that the app reads as a page update as page-updated', async () => {
    const { client, result, record } = await renderRunning({ isPageUpdate: isPageUpdateReport });

    act(() => client.settle('conversion-1', failedOutcome(PAGE_UPDATED_REASON)));

    await waitFor(() => expect(result.current.state).toEqual(failedReport(PAGE_UPDATED_REASON)));
    expect(record).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ outcome: 'page-updated' }) }),
    );
  });

  it('resumes a remembered conversion that still runs', async () => {
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    client.add('conversion-7', 'draft.md', EARLIER_STARTED_AT);
    memory.remember('review.md', 'conversion-7');

    const { result } = renderConversion({ client, memory });

    expect(result.current.state).toEqual({ status: 'checking' });
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'running', base: 'draft', startedAt: EARLIER_STARTED_AT }),
    );
  });

  it("writes a remembered conversion that loaded while no page watched it as the document's visualization", async () => {
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    client.settle('conversion-7', doneOutcome('draft', { id: 'conversion-7' }));
    memory.remember('review.md', 'conversion-7');

    const { result, onLoaded } = renderConversion({ client, memory });

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(onLoaded).toHaveBeenCalledWith(CHART_TEXT, undefined);
  });

  it('forgets a remembered conversion that the server no longer holds', async () => {
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    memory.remember('review.md', 'conversion-7');

    const { result } = renderConversion({ memory });

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('cancels the running conversion', async () => {
    const { memory, result, announce } = await renderRunning();

    act(() => result.current.cancel());

    await waitFor(() =>
      expect(result.current.state).toEqual({ status: 'idle', report: { kind: 'cancelled', durationMs: 83_000 } }),
    );
    expect(announce).toHaveBeenCalledTimes(2);
    expect(announce).toHaveBeenLastCalledWith('review: cancelled');
    expect(memory.read('review.md')).toBeUndefined();
  });

  it('keeps following a conversion that was not cancelled, and announces why', async () => {
    const { client, result, announce, onLoaded } = await renderRunning();
    client.cancelFailure = failedOutcome('The server answered 500.');

    act(() => result.current.cancel());

    await waitFor(() =>
      expect(announce).toHaveBeenLastCalledWith(
        'Creating the visualization of review was not cancelled. The server answered 500.',
      ),
    );
    expect(result.current.state).toEqual({ status: 'running', base: 'review', startedAt: FAKE_STARTED_AT });
    act(() => client.settle('conversion-1', doneOutcome('review')));
    await waitFor(() => expect(onLoaded).toHaveBeenCalledOnce());
  });

  it('waits for a finish that another hook started, and returns to the form once it forgot the conversion', async () => {
    const client = createFakeConversionClient();
    client.add('conversion-1', 'review.md');
    client.settle('conversion-1', doneOutcome('review'));
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    memory.remember('review.md', 'conversion-1');
    memory.markFinishing('review.md', true);

    const { result, onLoaded, record } = renderConversion({ client, memory });
    expect(result.current.state).toEqual({ status: 'checking' });
    expect(client.watching).toBe(0);

    act(() => {
      memory.forget('review.md');
      memory.markFinishing('review.md', false);
    });

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(onLoaded).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();
  });

  it('saves again a chart that the store refused before the view opened, without recording its end again', async () => {
    const client = createFakeConversionClient();
    client.add('conversion-1', 'review.md');
    client.settle('conversion-1', doneOutcome('review', STAMP));
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    memory.remember('review.md', 'conversion-1');
    memory.reportStatus('review.md', 'ended');

    const { result, record, announce } = renderConversion({ client, memory, failures: [STORE_FAILURE] });
    await waitFor(() => expect(result.current.state.status).toBe('unsaved'));
    act(() => result.current.retry());

    await waitFor(() => expect(result.current.state).toEqual({ status: 'idle' }));
    expect(record.mock.calls.map(([event]) => event.data)).toEqual([
      { name: 'review', outcome: 'failed' },
      { name: 'review', outcome: 'stored' },
    ]);
    expect(announce).not.toHaveBeenCalled();
  });

  it('completes its own finish after it closes, so that the app-level hook does not finish the conversion again', async () => {
    const { client, memory, onLoaded, unmount } = await renderRunning();
    const write = Promise.withResolvers<LoadFailure | undefined>();
    onLoaded.mockReturnValueOnce(write.promise);
    client.settle('conversion-1', doneOutcome('review', STAMP));
    await waitFor(() => expect(onLoaded).toHaveBeenCalledOnce());
    unmount();
    const writeChart = vi.fn<NamedChartWriter>().mockResolvedValue(undefined);
    renderHook(() =>
      useUnwatchedConversions(client, {
        memory,
        writeChart,
        announce: vi.fn(),
        describeReport: (base, report) => `${base}: ${report.kind}`,
      }),
    );

    await act(async () => {
      write.resolve(undefined);
      await write.promise;
    });

    expect(memory.read('review.md')).toBeUndefined();
    expect(writeChart).not.toHaveBeenCalled();
  });

  it('stops following on unmount and leaves the conversion remembered', async () => {
    const { client, memory, unmount } = await renderRunning();
    expect(client.watching).toBe(1);

    unmount();

    await waitFor(() => expect(client.watching).toBe(0));
    expect(memory.read('review.md')).toBe('conversion-1');
  });
});

// region | Helpers
/** What `renderConversion` takes in place of its defaults. */
interface RenderOptions {
  client?: FakeConversionClient;
  memory?: ConversionMemory;
  failures?: LoadFailure[];
  isPageUpdate?: ((report: ConversionReport) => boolean) | undefined;
  simulated?: boolean;
}

/**
 * Renders the hook on `PROMPT` with a fake client, a journal recorder, an `onLoaded` that returns each failure given,
 * then succeeds, a `describeReport` that names the base and the report's kind, and `isPageUpdate` if given.
 */
function renderConversion({
  client = createFakeConversionClient(),
  memory = createConversionMemory({ storageKey: STORAGE_KEY }),
  failures = [],
  isPageUpdate,
  simulated,
}: RenderOptions = {}) {
  const pending = [...failures];
  const onLoaded = vi.fn<ChartWriter>(() => Promise.resolve(pending.shift()));
  const announce = vi.fn<(text: string) => void>();
  const record = vi.fn<RecordJournalEvent>();
  function wrapper({ children }: { children: ReactNode }) {
    return createElement(DocumentJournalContext, { value: record }, children);
  }
  const view = renderHook(
    () =>
      usePromptConversion(PROMPT, client, {
        memory,
        onLoaded,
        announce,
        describeReport: (base, report) => `${base}: ${report.kind}`,
        isPageUpdate,
        simulated,
      }),
    { wrapper },
  );
  return { ...view, client, memory, onLoaded, announce, record };
}

/** Renders the hook and starts a conversion of `PROMPT` under its own name. */
async function renderRunning(options: Omit<RenderOptions, 'client' | 'memory'> = {}) {
  const view = renderConversion(options);
  act(() => view.result.current.convert());
  await waitFor(() => expect(view.client.watching).toBe(1));
  return view;
}

/** Returns the outcome of a conversion that loaded the chart's text, with the record of its start and end if given. */
function doneOutcome(
  base: string,
  { id = 'conversion-1', ...record }: { id?: string } & Partial<ConversionRecord> = {},
): ConversionOutcome {
  return {
    ok: true,
    conversion: { status: 'done', id, name: `${base}.md`, result: { ok: true, text: CHART_TEXT }, ...record },
  };
}

/** Returns the outcome of a conversion that failed for the reason given, with the record of its start and end. */
function failedEndedOutcome(reason: string): ConversionOutcome {
  return { ok: true, conversion: { status: 'failed', id: 'conversion-1', name: 'review.md', reason, ...STAMP } };
}

/** Returns an outcome that failed for the reason given. */
function failedOutcome(message: string): ConversionOutcome {
  return { ok: false, reason: 'failed', problems: [{ path: '', message }] };
}

/** Returns the idle state that reports the message as a failure. */
function failedReport(message: string) {
  return { status: 'idle', report: { kind: 'failed', problems: [{ path: '', message }] } };
}

/** Reports whether a report is a failure whose single problem states that the page was updated. */
function isPageUpdateReport(report: ConversionReport): boolean {
  return report.kind === 'failed' && report.problems[0]?.message === PAGE_UPDATED_REASON;
}

/** Returns the outcome of a conversion that the server does not hold. */
function notFoundOutcome(): ConversionOutcome {
  return { ok: false, reason: 'not-found', problems: [{ path: '', message: 'Not found.' }] };
}
// endregion | Helpers
