import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { checkMemexStore } from '../../check/check-memex.ts';
import { realGit, realGitWriter } from '../../git/git.ts';
import { commitAll, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeLegacyStoreRepo } from '../../test-utils/make-legacy-store-repo.ts';
import { applyConversion, MOVE_COMMIT_MESSAGE, REWRITE_COMMIT_MESSAGE } from '../apply-conversion.ts';
import { planConversion } from '../plan-conversion.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';
import type { StoreConversion } from '../types.ts';

describe(applyConversion, () => {
  it('converts the store in a commit of renames alone, then a rewrite, into a store that checks clean', async () => {
    const { repo, store } = await makeLegacyStoreRepo({ subdirectory: 'stores/notes' });
    const conversion = await planStore(store);

    const result = await applyConversion({ storePath: store, conversion, writer: realGitWriter });

    assert.ok(result.ok);
    expect(log(repo, '%s')).toEqual([REWRITE_COMMIT_MESSAGE, MOVE_COMMIT_MESSAGE, 'Add the legacy store']);
    const moveCommit = result.commits.move;
    assert.ok(moveCommit !== undefined);
    expect(runGitInFixture(repo, 'rev-parse', 'HEAD~1').trim()).toBe(moveCommit);
    const moveStatuses = runGitInFixture(repo, 'show', '--name-status', '--format=', moveCommit)
      .trim()
      .split('\n')
      .map((line) => line.split('\t', 1)[0]);
    expect(moveStatuses.length).toBe(conversion.moves.length);
    expect(moveStatuses.every((status) => status === 'R100')).toBe(true);
    expect(runGitInFixture(repo, 'status', '--porcelain')).toBe('');

    const { findings } = await checkMemexStore({ kbRoot: store });
    expect(findings.filter((finding) => finding.severity === 'error')).toEqual([]);
  });

  it('writes a title link on a table row in the form that memex resolves', async () => {
    const { store } = await makeLegacyStoreRepo();
    const conversion = await planStore(store);

    await applyConversion({ storePath: store, conversion, writer: realGitWriter });

    const [path, text] =
      Object.entries(conversion.writes).find(([key]) => key.includes('/prettier-reflows-markdown-tables--')) ?? [];
    assert.ok(path !== undefined && text !== undefined);
    expect(text).toMatch(
      /\| `printWidth` \| .*\[\[prettier-wraps-prose-at-120-columns--\w+\\\|Prettier wraps prose at 120 columns\]\]/,
    );
    const { findings } = await checkMemexStore({ kbRoot: store });
    expect(findings.filter((finding) => finding.rule === 'memex.unresolved-reference')).toEqual([]);
  });

  it("keeps the store's .gitignore and leaves the files that it ignores untracked", async () => {
    const { repo, store } = await makeLegacyStoreRepo({ subdirectory: 'stores/notes' });
    await writeFile(join(store, '.gitignore'), '.idea/\n', 'utf8');
    commitAll(repo, 'Ignore editor settings');
    runGitInFixture(repo, 'push', '--quiet');
    await mkdir(join(store, '.idea'));
    await writeFile(join(store, '.idea', 'workspace.xml'), '<project/>\n', 'utf8');
    const conversion = await planStore(store);

    const result = await applyConversion({ storePath: store, conversion, writer: realGitWriter });

    assert.ok(result.ok);
    expect(await readFile(join(store, '.gitignore'), 'utf8')).toBe('.idea/\n');
    expect(runGitInFixture(repo, 'ls-files', '--', 'stores/notes/.idea')).toBe('');
    expect(runGitInFixture(repo, 'status', '--porcelain')).toBe('');
  });

  it("keeps each moved file's history across the move commit", async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const conversion = await planStore(store);
    const moved = conversion.moves.find((move) => move.from.startsWith('content/events/'));
    assert.ok(moved !== undefined);

    await applyConversion({ storePath: store, conversion, writer: realGitWriter });

    expect(log(repo, '%s', '--follow', '--', moved.to).at(-1)).toBe('Add the legacy store');
  });

  it('makes the rewrite commit alone for a conversion without moves', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const conversion: StoreConversion = { moves: [], writes: { 'store.yaml': 'spec-version: 1\n' }, deletions: [] };

    const result = await applyConversion({ storePath: store, conversion, writer: realGitWriter });

    assert.ok(result.ok);
    expect(result.commits.move).toBeUndefined();
    expect(log(repo, '%s')).toEqual([REWRITE_COMMIT_MESSAGE, 'Add the legacy store']);
  });

  it('reports the step that failed and the move commit made before it, without undoing it', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const conversion = await planStore(store);
    const failingWriter = { ...realGitWriter, stagePaths: () => ({ ok: false as const, message: 'disk full' }) };

    const result = await applyConversion({ storePath: store, conversion, writer: failingWriter });

    assert.ok(!result.ok);
    expect(result).toMatchObject({ step: 'stage the converted files', message: 'disk full' });
    expect(result.moveCommit).toBe(runGitInFixture(repo, 'rev-parse', 'HEAD').trim());
  });
});

// region | Helpers

/** Returns the subjects or other fields of the repository's log, newest first. */
function log(repo: string, format: string, ...args: string[]): string[] {
  return runGitInFixture(repo, 'log', `--format=${format}`, ...args)
    .trim()
    .split('\n');
}

/** Plans the conversion of a registered fixture store, failing the test when it is refused. */
async function planStore(store: string): Promise<StoreConversion> {
  const plan = await planConversion({
    storePath: store,
    registry: { entries: [{ name: 'notes', path: store, description: 'Team notes', source: 'user' }], sources: {} },
    mintId: createSequentialMinter(),
    git: { git: realGit, writer: realGitWriter },
  });
  assert.ok(plan.status === 'planned', `expected a planned conversion, got ${plan.status}`);
  return plan.conversion;
}

// endregion | Helpers
