import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { SHARED_CI_WORKFLOW_PATH, SHARED_HOOKS_CONFIG_PATH } from '../render-seeds.ts';

const REPO_ROOT = join(import.meta.dirname, '../../../../..');

const PINNED_TOOLS = ['prettier', 'readyup', '@williamthorsen/kb'] as const;

describe('shared checks', () => {
  it.each(PINNED_TOOLS)('pins one version of %s across the shared CI workflow and hooks', async (tool) => {
    const files = await Promise.all(
      [SHARED_CI_WORKFLOW_PATH, SHARED_HOOKS_CONFIG_PATH].map((path) => readFile(join(REPO_ROOT, path), 'utf8')),
    );

    const versionsPerFile = files.map((content) => findPinnedVersions(content, tool));

    for (const versions of versionsPerFile) {
      expect(versions.length).toBeGreaterThan(0);
    }
    expect(new Set(versionsPerFile.flat()).size).toBe(1);
  });
});

// region | Helpers

/** Finds every version that `content` pins for `tool` in an `npx` invocation or an unpkg URL. */
function findPinnedVersions(content: string, tool: string): string[] {
  const escaped = tool.replaceAll(/[.*+?^${}()|[\]\\/]/g, String.raw`\$&`);
  const pattern = new RegExp(String.raw`(?:npx --yes (?:--package )?|unpkg\.com/)${escaped}@([^\s/]+)`, 'g');
  return content
    .matchAll(pattern)
    .map((match) => match[1] ?? '')
    .toArray();
}

// endregion | Helpers
