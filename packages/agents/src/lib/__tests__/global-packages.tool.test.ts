import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createPnpmGlobalPackageLookup } from '../global-packages.ts';

describe(createPnpmGlobalPackageLookup, () => {
  let binDir: string;

  beforeEach(async () => {
    binDir = await mkdtemp(path.join(tmpdir(), 'agents-pnpm-'));
  });

  afterEach(async () => {
    await rm(binDir, { recursive: true, force: true });
  });

  it('returns the install directory that `pnpm list --global` reports, running pnpm once', async () => {
    const listing = [{ dependencies: { '@scope/cli': { path: '/global/abc/node_modules/@scope/cli' } } }];
    await writeStubPnpm(binDir, `echo run >> "${path.join(binDir, 'runs')}"\necho '${JSON.stringify(listing)}'`);
    const lookup = createPnpmGlobalPackageLookup({ PATH: `${binDir}:/usr/bin:/bin` });

    expect(await lookup('@scope/cli')).toEqual({ dir: '/global/abc/node_modules/@scope/cli' });
    expect(await lookup('@scope/other')).toEqual({ searched: "pnpm's global packages" });
    expect(await readFile(path.join(binDir, 'runs'), 'utf8')).toBe('run\n');
  });

  it('reports that pnpm is not on PATH without throwing', async () => {
    const lookup = createPnpmGlobalPackageLookup({ PATH: binDir });

    expect(await lookup('@scope/cli')).toEqual({
      searched: "pnpm's global packages (not searched: pnpm is not on PATH)",
    });
  });

  it('reports a non-zero exit without throwing', async () => {
    await writeStubPnpm(binDir, 'exit 3');
    const lookup = createPnpmGlobalPackageLookup({ PATH: `${binDir}:/usr/bin:/bin` });

    expect(await lookup('@scope/cli')).toEqual({
      searched: "pnpm's global packages (not searched: pnpm exited with status 3)",
    });
  });
});

// region | Helpers

/** Writes an executable `pnpm` shell script whose body is `body`. */
async function writeStubPnpm(dir: string, body: string): Promise<void> {
  const file = path.join(dir, 'pnpm');
  await writeFile(file, `#!/bin/sh\n${body}\n`, 'utf8');
  await chmod(file, 0o755);
}

// endregion | Helpers
