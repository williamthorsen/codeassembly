import { describe, expect, it } from 'vitest';

import { findReleaseRefusal } from '../check-latest-release.ts';

describe(findReleaseRefusal, () => {
  it.each([
    ['1.2.3', '1.2.3'],
    ['1.2.4', '1.2.3'],
    ['2.0.0', '1.9.9'],
  ])('accepts kb %s when the newest release is %s', (running, version) => {
    expect(findReleaseRefusal({ running, latest: { ok: true, version } })).toBeUndefined();
  });

  it.each([
    ['1.2.3', '1.2.4'],
    ['0.9.10', '0.10.0'],
    ['1.3.0-rc.1', '1.2.0'],
  ])('refuses kb %s when the newest release is %s, naming the npx remedy', (running, version) => {
    expect(findReleaseRefusal({ running, latest: { ok: true, version } })).toStrictEqual({
      path: '.',
      reason: expect.stringContaining('npx --yes @williamthorsen/kb@latest convert'),
    });
  });

  it('refuses when the newest release could not be looked up', () => {
    const refusal = findReleaseRefusal({ running: '1.2.3', latest: { ok: false, message: 'fetch failed' } });

    expect(refusal?.reason).toMatch(/could not be looked up.*fetch failed/);
  });
});
