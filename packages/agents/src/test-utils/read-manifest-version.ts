import { readFileSync } from 'node:fs';

/** Reads this package's manifest version directly, so that a test's expectation bypasses the code under test. */
export function readManifestVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'));
  const version: unknown =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest ? manifest.version : undefined;
  if (typeof version !== 'string') throw new TypeError('package.json does not declare a string version');
  return version;
}
