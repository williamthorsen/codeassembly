import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { realGit, realGitWriter } from '../../git/git.ts';
import { commitAll } from '../../test-utils/git-repo.ts';
import { makeLegacyStoreRepo } from '../../test-utils/make-legacy-store-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import type { KbRegistry, KbRegistryEntry } from '../../types.ts';
import { type ConversionPlan, planConversion, planRegistryConversions, STORE_PATH } from '../plan-conversion.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';

const GIT = { git: realGit, writer: realGitWriter };

describe(planConversion, () => {
  it('plans the conversion of a clean, registered store, titled from its description', async () => {
    const { store } = await makeLegacyStoreRepo();

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, description: 'Team notes' }]));

    assert.ok(plan.status === 'planned');
    expect(plan.name).toBe('notes');
    expect(plan.conversion.moves.length).toBeGreaterThan(0);
    expect(plan.conversion.writes['store.yaml']).toMatch(/^id: notes$/m);
    expect(plan.conversion.writes['store.yaml']).toMatch(/^title: Team notes$/m);
  });

  it('plans a store below its repository root', async () => {
    const { store } = await makeLegacyStoreRepo('stores/notes');

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, description: 'Team notes' }]));

    expect(plan.status).toBe('planned');
  });

  it('refuses a store that already has store.yaml, and nothing else', async () => {
    const { store } = await makeLegacyStoreRepo();
    await writeFile(join(store, 'store.yaml'), 'spec-version: 1\n', 'utf8');

    const plan = await planOne(store, makeRegistry([]));

    expect(refusalsOf(plan)).toEqual([{ path: 'store.yaml', reason: 'the store is already in the memex layout' }]);
  });

  it('refuses a store without a registry entry', async () => {
    const { store } = await makeLegacyStoreRepo();

    const plan = await planOne(store, makeRegistry([]));

    expect(plan.name).toBeNull();
    expect(refusalsOf(plan)).toEqual([
      { path: STORE_PATH, reason: 'no kb.yaml registry entry has the store as its path' },
    ]);
  });

  it('refuses an entry without a description and an entry marked readonly', async () => {
    const { store } = await makeLegacyStoreRepo();

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, readonly: true }]));

    expect(refusalsOf(plan).map((refusal) => refusal.reason)).toEqual([
      expect.stringContaining('has no description'),
      expect.stringContaining('is marked readonly'),
    ]);
  });

  it('refuses each uncommitted or untracked file, at its store-relative path', async () => {
    const { store } = await makeLegacyStoreRepo('stores/notes');
    const note = join(store, 'content', 'events', '01M8V89GP0MGJ8TB1X8118K39T.md');
    await writeFile(note, `${await readFile(note, 'utf8')}\nedited\n`, 'utf8');
    await writeFile(join(store, 'content', 'Loose.md'), 'x\n', 'utf8');

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, description: 'Team notes' }]));

    expect(
      refusalsOf(plan)
        .map((refusal) => refusal.path)
        .toSorted(),
    ).toEqual(['content/Loose.md', 'content/events/01M8V89GP0MGJ8TB1X8118K39T.md']);
  });

  it('refuses a store outside a git working tree', async () => {
    const store = await makeTempDir('kb-convert-');

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, description: 'Team notes' }]));

    expect(refusalsOf(plan)).toEqual([{ path: STORE_PATH, reason: 'the store is not in a git working tree' }]);
  });

  it("passes the conversion's own refusals through", async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const linker =
      '---\nrecordType: assertion\ntitle: Linker\ncreated: 2026-10-01\nupdated: 2026-10-01\ntags: [formatting]\n---\n\n[[other:Note]]\n';
    await writeFile(join(store, 'content', 'assertions', 'tooling', 'Linker.md'), linker, 'utf8');
    commitAll(repo, 'Add a linking note');

    const plan = await planOne(store, makeRegistry([{ name: 'notes', path: store, description: 'Team notes' }]));

    expect(refusalsOf(plan).map((refusal) => refusal.reason)).toContainEqual(
      expect.stringContaining('names the store other'),
    );
  });
});

describe(planRegistryConversions, () => {
  it('plans every registered store and reports one absent from this machine', async () => {
    const { store } = await makeLegacyStoreRepo();
    const absent = join(await makeTempDir('kb-convert-'), 'not-here');

    const plans = await planRegistryConversions({
      registry: makeRegistry([
        { name: 'notes', path: store, description: 'Team notes' },
        { name: 'gone', path: absent, description: 'Gone' },
      ]),
      mintId: createSequentialMinter(),
      git: GIT,
    });

    expect(plans.map((plan) => [plan.name, plan.status])).toEqual([
      ['notes', 'planned'],
      ['gone', 'absent'],
    ]);
  });
});

// region | Helpers

/** Builds a merged registry from its entries. */
function makeRegistry(entries: Omit<KbRegistryEntry, 'source'>[]): KbRegistry {
  return { entries: entries.map((entry) => ({ ...entry, source: 'user' })), sources: {} };
}

/** Plans one store with predictable ids. */
async function planOne(storePath: string, registry: KbRegistry): Promise<ConversionPlan> {
  return planConversion({ storePath, registry, mintId: createSequentialMinter(), git: GIT });
}

/** Returns a refused plan's refusals, failing the test for any other plan. */
function refusalsOf(plan: ConversionPlan): { path: string; reason: string }[] {
  assert.ok(plan.status === 'refused', `expected a refused plan, got ${plan.status}`);
  return plan.refusals;
}

// endregion | Helpers
