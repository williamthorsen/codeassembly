import { vi } from 'vitest';

/** A device pixel ratio stubbed for a test, with the resolution queries that the page has registered. */
export interface DevicePixelRatioStub {
  /** Changes the ratio and fires the change event on every query that matches the old ratio. */
  changeTo: (ratio: number) => void;
  /** Returns how many change listeners are registered across the queries. */
  countListeners: () => number;
}

/**
 * Stubs `window.devicePixelRatio` and `window.matchMedia`, since happy-dom evaluates neither resolution queries nor
 * their change events.
 */
export function stubDevicePixelRatio(initialRatio: number): DevicePixelRatioStub {
  let ratio = initialRatio;
  const queries: Array<{ ratio: number; listeners: Set<() => void> }> = [];
  vi.spyOn(window, 'devicePixelRatio', 'get').mockImplementation(() => ratio);
  vi.stubGlobal('matchMedia', (media: string) => {
    const query = {
      ratio: Number.parseFloat(/resolution:\s*([\d.]+)dppx/.exec(media)?.[1] ?? 'NaN'),
      listeners: new Set<() => void>(),
    };
    queries.push(query);
    return {
      media,
      matches: query.ratio === ratio,
      addEventListener: (_type: string, listener: () => void) => query.listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => query.listeners.delete(listener),
    };
  });
  return {
    changeTo(nextRatio) {
      const previousRatio = ratio;
      ratio = nextRatio;
      for (const query of queries.filter((candidate) => candidate.ratio === previousRatio)) {
        for (const listener of [...query.listeners]) listener();
      }
    },
    countListeners: () => queries.reduce((count, query) => count + query.listeners.size, 0),
  };
}
