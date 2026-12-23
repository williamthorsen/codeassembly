import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import releaseKitConfig from '../../.config/release-kit.config.ts';

const SEMVER = String.raw`\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?`;

const root = path.resolve(import.meta.dirname, '../..');
const references = releaseKitConfig.workspaces?.find((workspace) => workspace.dir === 'kb')?.versionReferences ?? [];
const pins = references.map(({ file, prefix }) => {
  const text = readFileSync(path.join(root, file), 'utf8');
  return {
    file,
    kbPins: readPins(text, escapeRegExp(prefix)),
    prettier: readPins(text, String.raw`\bprettier@`)[0],
    readyup: readPins(text, String.raw`\breadyup@`)[0],
  };
});

describe('the shared knowledge-base checks', () => {
  it('are declared as version references of the kb workspace in the release-kit config', () => {
    expect(references).not.toHaveLength(0);
  });

  it.each(pins)('$file pins the kb version that packages/kb/package.json declares at every pin', ({ kbPins }) => {
    const version = readKbVersion();

    expect(kbPins).not.toHaveLength(0);
    expect(
      kbPins,
      'release-kit prepare rewrites these pins on each kb release; set a hand-edited pin to the package version.',
    ).toStrictEqual(kbPins.map(() => version));
  });

  it.each(['prettier', 'readyup'] as const)('pin the same %s version in every file', (tool) => {
    const versions = pins.map((pin) => pin[tool]);

    expect(versions[0]).toBeDefined();
    expect(new Set(versions).size).toBe(1);
  });
});

// region | Helpers

/** Escapes the characters of a literal string that a regular expression treats as syntax. */
function escapeRegExp(text: string): string {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

/** Returns the version that follows each match of a pin pattern in a file's text, in order of appearance. */
function readPins(text: string, prefixPattern: string): string[] {
  return text
    .matchAll(new RegExp(`${prefixPattern}(${SEMVER})`, 'g'))
    .map((match) => match[1] ?? '')
    .toArray();
}

/** Reads the version that kb's `package.json` declares. */
function readKbVersion(): string {
  const manifest: unknown = JSON.parse(readFileSync(path.join(root, 'packages/kb/package.json'), 'utf8'));
  if (typeof manifest !== 'object' || manifest === null || !('version' in manifest)) {
    throw new Error('packages/kb/package.json does not declare a version.');
  }
  const { version } = manifest;
  if (typeof version !== 'string') {
    throw new TypeError('packages/kb/package.json declares a version that is not a string.');
  }
  return version;
}

// endregion | Helpers
