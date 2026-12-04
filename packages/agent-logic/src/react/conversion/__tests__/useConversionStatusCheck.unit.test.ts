// @vitest-environment happy-dom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createConversionMemory } from '../create-conversion-memory.ts';
import { createFakeConversionClient } from '../test-utils/create-fake-conversion-client.ts';
import { CONVERSION_CHECK_INTERVAL_MS, useConversionStatusCheck } from '../useConversionStatusCheck.ts';

const STORAGE_KEY = 'test-app:conversion:';

describe(useConversionStatusCheck, () => {
  afterEach(() => {
    vi.useRealTimers();
    globalThis.localStorage.clear();
  });

  it('reads a remembered conversion, and records it as inactive once it ended', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    client.add('conversion-1', 'review.md');
    memory.remember('review.md', 'conversion-1');
    renderHook(() => useConversionStatusCheck(client, memory));
    await waitFor(() => expect(memory.isActive('review.md')).toBe(true));

    client.settle('conversion-1', {
      ok: true,
      conversion: { status: 'cancelled', id: 'conversion-1', name: 'review.md' },
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CONVERSION_CHECK_INTERVAL_MS);
    });

    expect(memory.isActive('review.md')).toBe(false);
    expect(memory.read('review.md')).toBe('conversion-1');
  });

  it('forgets a remembered conversion that the client does not know', async () => {
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    memory.remember('review.md', 'conversion-1');

    renderHook(() => useConversionStatusCheck(createFakeConversionClient(), memory));

    await waitFor(() => expect(memory.read('review.md')).toBeUndefined());
  });

  it('records a conversion that the client cannot read as inactive, and keeps its id', async () => {
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    vi.spyOn(client, 'read').mockRejectedValue(new Error('The server is down.'));
    memory.remember('review.md', 'conversion-1');

    renderHook(() => useConversionStatusCheck(client, memory));

    await waitFor(() => expect(memory.isActive('review.md')).toBe(false));
    expect(memory.read('review.md')).toBe('conversion-1');
  });

  it('leaves a conversion that a prompt view follows to that view', async () => {
    const client = createFakeConversionClient();
    const memory = createConversionMemory({ storageKey: STORAGE_KEY });
    const read = vi.spyOn(client, 'read');
    memory.markWatched('review.md', true);
    memory.remember('review.md', 'conversion-1');

    renderHook(() => useConversionStatusCheck(client, memory));
    // Let the hook's effect run its first check.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(read).not.toHaveBeenCalled();
  });
});
