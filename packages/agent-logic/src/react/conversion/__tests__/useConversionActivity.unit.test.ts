// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { createConversionMemory } from '../create-conversion-memory.ts';
import { useConversionActivity } from '../useConversionActivity.ts';

describe(useConversionActivity, () => {
  afterEach(() => {
    globalThis.localStorage.clear();
  });

  it('re-renders with the active conversions of its memory as they change', () => {
    const memory = createConversionMemory({ storageKey: 'test-app:conversion:' });
    const { result } = renderHook(() => useConversionActivity(memory));
    expect(result.current('review.md')).toBe(false);

    act(() => memory.markStarting('review.md'));
    expect(result.current('review.md')).toBe(true);

    act(() => {
      memory.remember('review.md', 'conversion-1');
      memory.clearStarting('review.md');
    });
    expect(result.current('review.md')).toBe(true);
    expect(result.current('notes.md')).toBe(false);

    act(() => memory.reportStatus('review.md', 'ended'));
    expect(result.current('review.md')).toBe(false);
  });

  it("does not read another memory's conversions", () => {
    const memory = createConversionMemory({ storageKey: 'test-app:conversion:' });
    const other = createConversionMemory({ storageKey: 'test-app:simulated-conversion:' });
    const { result } = renderHook(() => useConversionActivity(memory));

    act(() => other.remember('review.md', 'conversion-1'));

    expect(result.current('review.md')).toBe(false);
  });
});
