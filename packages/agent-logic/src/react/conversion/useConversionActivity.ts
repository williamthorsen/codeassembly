import { useCallback, useSyncExternalStore } from 'react';

import type { ConversionMemory } from './create-conversion-memory.ts';

/**
 * Returns the function that reports whether a prompt's conversion in the memory is active, and re-renders the caller
 * whenever the active conversions change; the app reads it to refuse renaming or deleting a document that converts.
 *
 * @stage proposed
 * @experimental
 */
export function useConversionActivity(memory: ConversionMemory): (promptFileName: string) => boolean {
  const version = useSyncExternalStore(memory.subscribe, memory.readVersion, memory.readVersion);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` renews the function for memoized consumers.
  return useCallback((promptFileName: string) => memory.isActive(promptFileName), [memory, version]);
}
