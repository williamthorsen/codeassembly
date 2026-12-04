import { describe, expect, it } from 'vitest';

import type { Charge } from '../../../journal/charge.ts';
import { buildConversionReport } from '../conversion-report.ts';

const RUN = {
  id: 'c1',
  name: 'greeter.md',
  startedAt: '2026-12-04T10:00:00.000Z',
  endedAt: '2026-12-04T10:01:30.000Z',
};
const CHARGE: Charge = { payer: 'own-account', basis: 'usage' };

describe(buildConversionReport, () => {
  it('reports a cancellation with its duration and charge', () => {
    expect(buildConversionReport({ ...RUN, status: 'cancelled' }, CHARGE)).toStrictEqual({
      kind: 'cancelled',
      charge: CHARGE,
      durationMs: 90_000,
    });
  });

  it('reports a failure with its reason as the one problem', () => {
    expect(buildConversionReport({ ...RUN, status: 'failed', reason: 'The agent stopped.' })).toStrictEqual({
      kind: 'failed',
      problems: [{ path: '', message: 'The agent stopped.' }],
      charge: undefined,
      durationMs: 90_000,
    });
  });

  it('reports an out-of-scope verdict with its reason', () => {
    const result = { ok: false as const, outOfScope: { reason: 'It is not an agent prompt.' } };

    expect(buildConversionReport({ ...RUN, status: 'done', result })).toMatchObject({
      kind: 'out-of-scope',
      reason: 'It is not an agent prompt.',
    });
  });

  it('reports the problems of a last draft that did not convert', () => {
    const problems = [{ path: 'states', message: 'Add a state.' }];

    expect(buildConversionReport({ ...RUN, status: 'done', result: { ok: false, problems } })).toMatchObject({
      kind: 'not-loaded',
      problems,
    });
  });

  it('omits the duration when the state lacks a time or ends before it starts', () => {
    const { startedAt: _, ...withoutStart } = RUN;

    expect(buildConversionReport({ ...withoutStart, status: 'cancelled' }).durationMs).toBeUndefined();
    expect(
      buildConversionReport({ ...RUN, endedAt: '2026-12-04T09:59:00.000Z', status: 'cancelled' }).durationMs,
    ).toBeUndefined();
  });
});
