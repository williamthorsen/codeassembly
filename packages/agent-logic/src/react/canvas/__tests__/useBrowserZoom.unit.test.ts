// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { stubDevicePixelRatio } from '../test-utils/stub-device-pixel-ratio.ts';
import { useBrowserZoom } from '../useBrowserZoom.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe(useBrowserZoom, () => {
  it('returns the browser zoom estimated from the device pixel ratio', () => {
    stubDevicePixelRatio(2.2);

    expect(renderHook(() => useBrowserZoom()).result.current).toBeCloseTo(1.1);
  });

  it('updates when the device pixel ratio changes, and again on a later change', () => {
    const ratio = stubDevicePixelRatio(2);
    const { result } = renderHook(() => useBrowserZoom());

    act(() => {
      ratio.changeTo(2.5);
    });
    expect(result.current).toBeCloseTo(1.25);

    act(() => {
      ratio.changeTo(3);
    });
    expect(result.current).toBeCloseTo(1.5);
  });

  it('stops listening on unmount', () => {
    const ratio = stubDevicePixelRatio(1);
    const { unmount } = renderHook(() => useBrowserZoom());

    unmount();

    expect(ratio.countListeners()).toBe(0);
  });
});
