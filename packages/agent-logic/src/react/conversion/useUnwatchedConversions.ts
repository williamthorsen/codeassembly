import { useEffect, useRef } from 'react';

import type { ConversionOutcome } from '../../client/create-conversion-client.ts';
import type { EndedConversionState } from '../../conversion-protocol/conversion-schemas.ts';
import { useRecordJournalEvent } from '../../journal/DocumentJournalContext.ts';
import type { ConversionRecord } from '../../schema/agent-logic-schema.ts';
import type { LoadFailure } from '../hooks/document-types.ts';
import { readPromptKind } from '../prompt-kind/prompt-kind.ts';
import type { ConversionReport } from './conversion-report.ts';
import type { ConversionMemory, ConversionStatus } from './create-conversion-memory.ts';
import { finishConversion } from './finish-conversion.ts';
import type { PromptConversionClient } from './usePromptConversion.ts';

/**
 * How often a remembered conversion that still runs is read again, as the client's `watch` reads.
 *
 * @stage proposed
 * @experimental
 */
export const CONVERSION_CHECK_INTERVAL_MS = 2000;

/**
 * Writes a converted chart under the document's name, keeping the record of its conversion, without opening it, or
 * returns why it did not.
 *
 * @stage proposed
 * @experimental
 */
export type NamedChartWriter = (
  name: string,
  text: string,
  record?: ConversionRecord,
) => Promise<LoadFailure | undefined>;

/**
 * What `useUnwatchedConversions` needs from the app: the same as `usePromptConversion`'s options, with a writer that
 * takes the document's name, because no document is open.
 *
 * @stage proposed
 * @experimental
 */
export interface UnwatchedConversionsOptions {
  /** The memory of the running conversions on the hook's client. */
  memory: ConversionMemory;
  writeChart: NamedChartWriter;
  announce: (text: string) => void;
  /** Returns the announcement of a conversion that ended without a chart, named by the document's name. */
  describeReport: (base: string, report: ConversionReport) => string;
  /**
   * Returns whether a conversion that ended without a chart stopped because the page was updated, which the journal
   * then records as `page-updated` without a duration.
   */
  isPageUpdate?: ((report: ConversionReport) => boolean) | undefined;
  /**
   * Whether the client simulates conversions, which the journal entries and the conversion record of each written chart
   * mark.
   */
  simulated?: boolean | undefined;
}

/**
 * Follows, through the client, each conversion in the memory that no prompt view watches: reads it once when it is
 * first remembered, then again while it runs or cannot be read, and records each status. Finishes one that ended as a
 * prompt view would: writes its chart through `writeChart`, records its end in the document journal, and announces the
 * result. Forgets a conversion that the client does not know. An app mounts it once, below its `DocumentJournalContext`
 * provider.
 *
 * @stage proposed
 * @experimental
 */
export function useUnwatchedConversions(
  client: PromptConversionClient,
  { memory, writeChart, announce, describeReport, isPageUpdate, simulated = false }: UnwatchedConversionsOptions,
): void {
  const record = useRecordJournalEvent();
  const callbacksRef = useRef({ writeChart, announce, describeReport, isPageUpdate, record, simulated });
  useEffect(() => {
    callbacksRef.current = { writeChart, announce, describeReport, isPageUpdate, record, simulated };
  });

  useEffect(() => {
    const checked = new Map<string, ConversionStatus>();
    const inFlight = new Set<string>();
    let isActive = true;

    async function check(promptFileName: string, id: string): Promise<void> {
      inFlight.add(id);
      let outcome: ConversionOutcome | undefined;
      try {
        outcome = await client.read(id);
      } catch {
        outcome = undefined;
      }
      inFlight.delete(id);
      if (!isActive || !isUnwatched(promptFileName, id)) return;
      if (outcome !== undefined && !outcome.ok && outcome.reason === 'not-found') {
        memory.forget(promptFileName);
        return;
      }
      if (outcome?.ok === true && outcome.conversion.status !== 'running') {
        checked.set(id, 'ended');
        await finish(promptFileName, id, outcome.conversion);
        return;
      }
      const status = readOutcomeStatus(outcome);
      checked.set(id, status);
      memory.reportStatus(promptFileName, status);
    }

    /**
     * Reads each unwatched conversion not yet checked, and, when `isTick`, each one that still runs or whose last read
     * failed.
     */
    function checkAll(isTick: boolean): void {
      for (const { promptFileName, id } of memory.list()) {
        if (inFlight.has(id) || !isUnwatched(promptFileName, id)) continue;
        const status = checked.get(id);
        if (status === undefined || (isTick && status !== 'ended')) void check(promptFileName, id);
      }
    }

    /** Finishes an ended conversion, and announces a written chart or one that the store refused. */
    async function finish(promptFileName: string, id: string, conversion: EndedConversionState): Promise<void> {
      const name = readPromptKind(promptFileName)?.name ?? promptFileName;
      const current = callbacksRef.current;
      const finished = await finishConversion(
        { kind: 'ended', id, conversion, charge: client.readCharge?.(id) },
        {
          memory,
          promptFileName,
          name,
          writeChart: (text, conversionRecord) => current.writeChart(name, text, conversionRecord),
          announce: current.announce,
          describeReport: current.describeReport,
          isPageUpdate: current.isPageUpdate,
          record: current.record,
          simulated: current.simulated,
        },
      );
      if (finished.kind === 'written') callbacksRef.current.announce(`Created a visualization of ${name}.`);
      else if (finished.kind === 'unsaved') callbacksRef.current.announce(`The chart of ${name} was not saved.`);
    }

    /**
     * Reports whether the conversion is still remembered under the prompt and left to this hook: not watched by a
     * prompt view, not being finished, and not finished with its chart unsaved.
     */
    function isUnwatched(promptFileName: string, id: string): boolean {
      return (
        memory.read(promptFileName) === id &&
        !memory.isWatched(promptFileName) &&
        !memory.isFinishing(promptFileName) &&
        memory.readStatus(promptFileName) !== 'ended'
      );
    }

    checkAll(false);
    const unsubscribe = memory.subscribe(() => checkAll(false));
    const interval = setInterval(() => checkAll(true), CONVERSION_CHECK_INTERVAL_MS);
    return () => {
      isActive = false;
      unsubscribe();
      clearInterval(interval);
    };
  }, [client, memory]);
}

// region | Helpers
/** Returns the status of a read of a conversion that did not end: running, or unreadable when the read failed. */
function readOutcomeStatus(outcome: ConversionOutcome | undefined): 'running' | 'unreadable' {
  return outcome?.ok === true ? 'running' : 'unreadable';
}
// endregion | Helpers
