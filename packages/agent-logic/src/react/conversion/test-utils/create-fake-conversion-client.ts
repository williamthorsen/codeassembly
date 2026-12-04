import type { ConversionOutcome } from '../../../client/create-conversion-client.ts';
import { DEFAULT_CONVERSION_TIMEOUT_MS } from '../../../conversion-protocol/conversion-agent.ts';
import type { StartConversionRequest } from '../../../conversion-protocol/conversion-schemas.ts';
import type { Charge } from '../../../journal/charge.ts';
import type { PromptConversionClient } from '../usePromptConversion.ts';

/**
 * A conversion client held in memory, which records each start request in `starts` and reports the outcome and the
 * charge that a test sets for each conversion through `settle` and `setCharge`.
 */
export interface FakeConversionClient extends PromptConversionClient {
  /**
   * Holds a running conversion under the id, as though an earlier page had started it, at `startedAt` in ISO 8601 or
   * else at `FAKE_STARTED_AT`.
   */
  add: (id: string, name: string, startedAt?: string) => void;
  /** The outcome that the next `cancel` returns in place of cancelling, when set. */
  cancelFailure: ConversionOutcome | undefined;
  /** Sets the charge that `readCharge` reports for the conversion. */
  setCharge: (id: string, charge: Charge) => void;
  /** Sets the outcome that `read` and `watch` report for the conversion from now on. */
  settle: (id: string, outcome: ConversionOutcome) => void;
  /** The outcome that the next `start` returns in place of starting, when set. */
  startFailure: ConversionOutcome | undefined;
  starts: StartConversionRequest[];
  /** The number of watches that have not returned. */
  readonly watching: number;
}

/** The time at which the fake client ends a conversion that it cancels, 1 min 23 s after `FAKE_STARTED_AT`. */
export const FAKE_ENDED_AT = '2026-01-01T00:01:23.000Z';

/** The time at which the fake client starts a conversion, in ISO 8601, unless `add` names another. */
export const FAKE_STARTED_AT = '2026-01-01T00:00:00.000Z';

/** Creates a conversion client held in memory, whose conversions run until a test settles them. */
export function createFakeConversionClient(): FakeConversionClient {
  const outcomes = new Map<string, ConversionOutcome>();
  const charges = new Map<string, Charge>();
  const listeners = new Set<() => void>();
  let count = 0;
  let watching = 0;

  function readOutcome(id: string): ConversionOutcome {
    return outcomes.get(id) ?? NOT_FOUND;
  }

  function setOutcome(id: string, outcome: ConversionOutcome): void {
    outcomes.set(id, outcome);
    for (const listener of listeners) listener();
  }

  const client: FakeConversionClient = {
    cancelFailure: undefined,
    startFailure: undefined,
    starts: [],
    get watching() {
      return watching;
    },
    add(id, name, startedAt = FAKE_STARTED_AT) {
      setOutcome(id, buildRunningOutcome(id, name, startedAt));
    },
    cancel(id) {
      const failure = client.cancelFailure;
      if (failure !== undefined) {
        client.cancelFailure = undefined;
        return Promise.resolve(failure);
      }
      const outcome = readOutcome(id);
      if (outcome.ok && outcome.conversion.status === 'running') {
        const { name, startedAt } = outcome.conversion;
        setOutcome(id, { ok: true, conversion: { status: 'cancelled', id, name, startedAt, endedAt: FAKE_ENDED_AT } });
      }
      return Promise.resolve(readOutcome(id));
    },
    read(id) {
      return Promise.resolve(readOutcome(id));
    },
    readCharge(id) {
      return charges.get(id);
    },
    setCharge(id, charge) {
      charges.set(id, charge);
    },
    settle: setOutcome,
    start(request) {
      client.starts.push(request);
      const failure = client.startFailure;
      if (failure !== undefined) {
        client.startFailure = undefined;
        return Promise.resolve(failure);
      }
      count += 1;
      const id = `conversion-${count}`;
      setOutcome(id, buildRunningOutcome(id, request.name, FAKE_STARTED_AT));
      return Promise.resolve(readOutcome(id));
    },
    async *watch(id, { signal } = {}) {
      watching += 1;
      try {
        let reported: ConversionOutcome | undefined;
        while (signal?.aborted !== true) {
          const outcome = readOutcome(id);
          if (outcome !== reported) {
            reported = outcome;
            yield outcome;
            if (!outcome.ok || outcome.conversion.status !== 'running') return;
          }
          await waitForChange(listeners, signal);
        }
      } finally {
        watching -= 1;
      }
    },
  };
  return client;
}

// region | Helpers
const NOT_FOUND: ConversionOutcome = {
  ok: false,
  reason: 'not-found',
  problems: [{ path: '', message: 'The conversion is not held.' }],
};

/** Returns the outcome of a conversion that runs until its deadline. */
function buildRunningOutcome(id: string, name: string, startedAt: string): ConversionOutcome {
  const deadline = new Date(Date.parse(startedAt) + DEFAULT_CONVERSION_TIMEOUT_MS).toISOString();
  return { ok: true, conversion: { status: 'running', id, name, startedAt, deadline } };
}

/** Resolves once a test sets an outcome or the signal aborts. */
function waitForChange(listeners: Set<() => void>, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve) => {
    function finish(): void {
      listeners.delete(finish);
      signal?.removeEventListener('abort', finish);
      resolve();
    }
    listeners.add(finish);
    signal?.addEventListener('abort', finish, { once: true });
  });
}
// endregion | Helpers
