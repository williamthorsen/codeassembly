import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { findRepoRoot, KB_CHECK_FILES, readKbVersion, readPinnedVersions } from '../sync-kb-check-pins.ts';

const root = findRepoRoot();
const pins = KB_CHECK_FILES.map((file) => ({
  file,
  ...readPinnedVersions(readFileSync(path.join(root, file), 'utf8')),
}));

describe('the shared knowledge-base checks', () => {
  it.each(pins)('$file pins the kb version that packages/kb/package.json declares', ({ kb }) => {
    expect(kb, 'Run `node scripts/sync-kb-check-pins.ts` to sync the pin.').toBe(readKbVersion(root));
  });

  it.each(['prettier', 'readyup'] as const)('pin the same %s version in every file', (tool) => {
    const versions = pins.map((pin) => pin[tool]);

    expect(versions[0]).toBeDefined();
    expect(new Set(versions).size).toBe(1);
  });
});
