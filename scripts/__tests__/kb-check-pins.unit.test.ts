import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { findRepoRoot, KB_CHECK_FILES, readKbPins, readKbVersion, readPinnedVersions } from '../sync-kb-check-pins.ts';

const root = findRepoRoot();
const pins = KB_CHECK_FILES.map((file) => {
  const text = readFileSync(path.join(root, file), 'utf8');
  return { file, kbPins: readKbPins(text), ...readPinnedVersions(text) };
});

describe('the shared knowledge-base checks', () => {
  it.each(pins)('$file pins the kb version that packages/kb/package.json declares at every pin', ({ kbPins }) => {
    const version = readKbVersion(root);

    expect(kbPins).not.toHaveLength(0);
    expect(kbPins, 'Run `node scripts/sync-kb-check-pins.ts` to sync the pins.').toStrictEqual(
      kbPins.map(() => version),
    );
  });

  it.each(['prettier', 'readyup'] as const)('pin the same %s version in every file', (tool) => {
    const versions = pins.map((pin) => pin[tool]);

    expect(versions[0]).toBeDefined();
    expect(new Set(versions).size).toBe(1);
  });
});
