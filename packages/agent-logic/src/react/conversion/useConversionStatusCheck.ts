import { useEffect } from 'react';

import type { ConversionClient, ConversionOutcome } from '../../client/create-conversion-client.ts';
import type { ConversionMemory, ConversionStatus } from './create-conversion-memory.ts';

/**
 * How often a remembered conversion that still runs is read again, as the client's `watch` reads.
 *
 * @stage proposed
 * @experimental
 */
export const CONVERSION_CHECK_INTERVAL_MS = 2000;

/**
 * Reads, through the client, each conversion in the memory that no prompt view follows: once when it is first
 * remembered, then again while it runs. Records each status, and forgets a conversion that the client does not know.
 *
 * @stage proposed
 * @experimental
 */
export function useConversionStatusCheck(client: ConversionClient, memory: ConversionMemory): void {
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
      if (!isActive) return;
      if (outcome !== undefined && !outcome.ok && outcome.reason === 'not-found') {
        memory.forget(promptFileName);
        return;
      }
      const status = readStatus(outcome);
      checked.set(id, status);
      memory.reportStatus(promptFileName, status);
    }

    /** Reads each unwatched conversion not yet checked, and, when `isTick`, each one that still runs. */
    function checkAll(isTick: boolean): void {
      for (const { promptFileName, id } of memory.list()) {
        if (inFlight.has(id) || memory.isWatched(promptFileName)) continue;
        const status = checked.get(id);
        if (status === undefined || (isTick && status === 'running')) void check(promptFileName, id);
      }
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
/** Returns the status of a read: running, ended, or unreadable when the read failed. */
function readStatus(outcome: ConversionOutcome | undefined): ConversionStatus {
  if (outcome === undefined || !outcome.ok) return 'unreadable';
  return outcome.conversion.status === 'running' ? 'running' : 'ended';
}
// endregion | Helpers
