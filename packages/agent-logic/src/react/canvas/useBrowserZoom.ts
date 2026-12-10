import { useSyncExternalStore } from 'react';

import { estimateBrowserZoom } from './zoom-levels.ts';

/** Returns the estimated browser zoom, updating when the device pixel ratio changes. */
export function useBrowserZoom(): number {
  const devicePixelRatio = useSyncExternalStore(subscribeToDevicePixelRatio, readDevicePixelRatio, readServerRatio);
  return estimateBrowserZoom(devicePixelRatio);
}

// region | Helpers
/** Returns the device pixel ratio. */
function readDevicePixelRatio(): number {
  return globalThis.devicePixelRatio;
}

/** Returns the ratio of an unzoomed 1x display, since a server render has no display. */
function readServerRatio(): number {
  return 1;
}

/**
 * Calls `onChange` whenever the device pixel ratio changes. A resolution query fires once, when the ratio leaves its
 * value, so each change replaces the query with one for the new ratio.
 */
function subscribeToDevicePixelRatio(onChange: () => void): () => void {
  let query = globalThis.matchMedia(`(resolution: ${globalThis.devicePixelRatio}dppx)`);
  function handleChange(): void {
    query.removeEventListener('change', handleChange);
    query = globalThis.matchMedia(`(resolution: ${globalThis.devicePixelRatio}dppx)`);
    query.addEventListener('change', handleChange);
    onChange();
  }
  query.addEventListener('change', handleChange);
  return () => {
    query.removeEventListener('change', handleChange);
  };
}
// endregion | Helpers
