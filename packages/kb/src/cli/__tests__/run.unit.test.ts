import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { HELP, run } from '../run.ts';

describe('run', () => {
  it.each([['--version'], ['-V']])("prints the package's version for %s", async (flag) => {
    const output = await run({ argv: [flag], cwd: '/' });

    expect(output).toStrictEqual({ exitCode: 0, stdout: `${MANIFEST_VERSION}\n`, stderr: '' });
  });

  it('prints the version when --output-style precedes --version', async () => {
    const output = await run({ argv: ['--output-style', 'plain', '--version'], cwd: '/' });

    expect(output.stdout).toBe(`${MANIFEST_VERSION}\n`);
  });

  it('lists --version in the top-level help', () => {
    expect(HELP).toMatch(/-V, --version/);
  });
});

const MANIFEST_VERSION = readManifestVersion();

// region | Helpers
/** Reads the version from the package manifest directly, independent of the helper under test. */
function readManifestVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
  const version: unknown =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest ? manifest.version : undefined;
  if (typeof version !== 'string') throw new TypeError('package.json does not declare a string version');
  return version;
}
// endregion | Helpers
