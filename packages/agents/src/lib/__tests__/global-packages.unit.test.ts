import { describe, expect, it } from 'vitest';

import { parsePnpmGlobalListing } from '../global-packages.ts';

describe(parsePnpmGlobalListing, () => {
  it('maps each listed package to the install directory that pnpm reports', () => {
    const stdout = JSON.stringify([
      {
        path: '/pnpm/global/v11',
        dependencies: {
          '@scope/cli': { from: '@scope/cli', version: '1.0.0', path: '/pnpm/global/v11/abc/node_modules/@scope/cli' },
        },
      },
    ]);

    expect(parsePnpmGlobalListing(stdout)).toEqual({
      paths: new Map([['@scope/cli', '/pnpm/global/v11/abc/node_modules/@scope/cli']]),
    });
  });

  it('reads a global installation without any packages as an empty listing', () => {
    expect(parsePnpmGlobalListing(JSON.stringify([{ path: '/pnpm/global/v11' }]))).toEqual({ paths: new Map() });
    expect(parsePnpmGlobalListing('[]')).toEqual({ paths: new Map() });
  });

  it('reports output that is not JSON as a failure', () => {
    expect(parsePnpmGlobalListing('ERR_PNPM_SOMETHING')).toEqual({ failure: 'pnpm printed output that is not JSON' });
  });

  it('reports JSON of another shape as a failure', () => {
    expect(parsePnpmGlobalListing(JSON.stringify({ dependencies: {} }))).toEqual({
      failure: 'pnpm printed JSON of an unexpected shape',
    });
    expect(parsePnpmGlobalListing(JSON.stringify([{ dependencies: { cli: { version: '1.0.0' } } }]))).toEqual({
      failure: 'pnpm printed JSON of an unexpected shape',
    });
  });
});
