import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { MOVE_COMMIT_MESSAGE, REWRITE_COMMIT_MESSAGE } from '../../convert/apply-conversion.ts';
import type { ReleaseLookup } from '../../convert/check-latest-release.ts';
import { type KbGitWriter, realGitWriter } from '../../git/git.ts';
import { cloneFixture, commitAll, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeLegacyStoreRepo } from '../../test-utils/make-legacy-store-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { isRecord } from '../../type-guards.ts';
import { runConvert } from '../commands/convert.ts';
import { run } from '../run.ts';

describe('kb convert', () => {
  it('converts the store in two commits and reports them', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const home = await makeHome({ notes: { path: store, description: 'Team notes' } });

    const result = await run({ argv: ['convert'], cwd: store, home, lookupLatestRelease: lookupFirstRelease });

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe('');
    expect(result.stdout).toMatch(/^notes \(.+\): converted: \d+ moves, \d+ writes, 1 deletions, in commits /m);
    expect(runGitInFixture(repo, 'log', '--format=%s', '-2').trim().split('\n')).toEqual([
      REWRITE_COMMIT_MESSAGE,
      MOVE_COMMIT_MESSAGE,
    ]);
  });

  it('reports a conversion that stops after the move commit as failed, with the step and the commit', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const home = await makeHome({ notes: { path: store, description: 'Team notes' } });
    let commits = 0;
    const writer: KbGitWriter = {
      ...realGitWriter,
      commitDirectory: (input) => {
        commits += 1;
        return commits === 1 ? realGitWriter.commitDirectory(input) : { ok: false, message: 'hook failed' };
      },
    };

    const result = await runConvert({
      argv: ['--json'],
      cwd: store,
      home,
      writer,
      lookupLatestRelease: lookupFirstRelease,
    });

    const moveCommit = runGitInFixture(repo, 'rev-parse', 'HEAD').trim();
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout)).toMatchObject({
      stores: [
        {
          name: 'notes',
          status: 'failed',
          failure: { step: 'commit the converted files', message: 'hook failed', moveCommit },
        },
      ],
    });
    expect(result.stderr).toContain(`the move commit ${moveCommit} was made`);
  });

  it('writes nothing under --dry-run, and lists each change under --verbose', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const home = await makeHome({ notes: { path: store, description: 'Team notes' } });
    const head = runGitInFixture(repo, 'rev-parse', 'HEAD');

    const result = await run({
      argv: ['convert', '--dry-run', '-v'],
      cwd: store,
      home,
      lookupLatestRelease: lookupFirstRelease,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/^notes \(.+\): would convert: /m);
    expect(result.stdout).toMatch(/^ {2}move {5}content\/events\/\S+ -> records\/observations\//m);
    expect(result.stdout).toMatch(/^ {2}write {4}store\.yaml$/m);
    expect(result.stdout).toMatch(/^kb convert: dry run, nothing written: 1 would convert, 0 refused;/m);
    expect(runGitInFixture(repo, 'rev-parse', 'HEAD')).toBe(head);
    expect(runGitInFixture(repo, 'status', '--porcelain')).toBe('');
  });

  it('reports every registered store under --dry-run --all as JSON, and one absent from this machine', async () => {
    const { store } = await makeLegacyStoreRepo();
    const { store: bare } = await makeLegacyStoreRepo();
    const absent = join(await makeTempDir('kb-convert-'), 'not-here');
    const home = await makeHome({
      notes: { path: store, description: 'Team notes' },
      gone: { path: absent, description: 'Gone' },
      bare: { path: bare },
    });

    const result = await run({
      argv: ['convert', '--dry-run', '--all', '--json'],
      cwd: store,
      home,
      lookupLatestRelease: lookupFirstRelease,
    });

    expect(result.exitCode).toBe(1);
    const parsed: unknown = JSON.parse(result.stdout);
    expect(isRecord(parsed) && Array.isArray(parsed['stores'])).toBe(true);
    expect(parsed).toMatchObject({
      stores: [
        {
          name: 'notes',
          status: 'planned',
          refusals: [],
          conversion: { writes: expect.arrayContaining(['store.yaml']) },
        },
        { name: 'gone', status: 'absent', refusals: [] },
        {
          name: 'bare',
          status: 'refused',
          refusals: [{ path: '.', reason: expect.stringContaining('no description') }],
        },
      ],
    });
  });

  it('reports a clone behind its upstream as refused under --dry-run and --dry-run --all', async () => {
    const { store, remote } = await makeLegacyStoreRepo();
    const { store: fresh } = await makeLegacyStoreRepo();
    await pushCommitFromOtherClone(remote, 'Other.md');
    const home = await makeHome({
      notes: { path: store, description: 'Team notes' },
      fresh: { path: fresh, description: 'Fresh notes' },
    });

    const single = await run({
      argv: ['convert', '--dry-run'],
      cwd: store,
      home,
      lookupLatestRelease: lookupFirstRelease,
    });
    const all = await run({
      argv: ['convert', '--dry-run', '--all', '--json'],
      cwd: store,
      home,
      lookupLatestRelease: lookupFirstRelease,
    });

    expect(single.exitCode).toBe(1);
    expect(single.stdout).toMatch(/^ {2}refused {2}\.: HEAD differs from origin\/\S+, with 1 behind and 0 ahead;/m);
    expect(all.exitCode).toBe(1);
    expect(JSON.parse(all.stdout)).toMatchObject({
      stores: [
        { name: 'notes', status: 'refused', refusals: [{ path: '.', reason: expect.stringContaining('1 behind') }] },
        { name: 'fresh', status: 'planned', refusals: [] },
      ],
    });
  });

  it('exits 1 without a commit for a clone whose upstream another clone converted', async () => {
    const { repo, store, remote } = await makeLegacyStoreRepo();
    await pushCommitFromOtherClone(remote, 'store.yaml');
    const home = await makeHome({ notes: { path: store, description: 'Team notes' } });
    const head = runGitInFixture(repo, 'rev-parse', 'HEAD');

    const result = await run({ argv: ['convert'], cwd: store, home, lookupLatestRelease: lookupFirstRelease });

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toMatch(/^ {2}refused {2}\.: origin\/\S+ already has store\.yaml, so another clone/m);
    expect(runGitInFixture(repo, 'rev-parse', 'HEAD')).toBe(head);
    expect(runGitInFixture(repo, 'status', '--porcelain')).toBe('');
  });

  it('exits 1 with each refusal, writing nothing, for a store without a registry entry', async () => {
    const { repo, store } = await makeLegacyStoreRepo();
    const head = runGitInFixture(repo, 'rev-parse', 'HEAD');

    const result = await run({
      argv: ['convert'],
      cwd: store,
      home: await makeTempDir('kb-cli-home-'),
      lookupLatestRelease: lookupFirstRelease,
    });

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain('  refused  .: no kb.yaml registry entry has the store as its path');
    expect(result.stdout).toMatch(/kb convert: the store was not converted; resolve each refusal/);
    expect(runGitInFixture(repo, 'rev-parse', 'HEAD')).toBe(head);
  });

  it.each([
    [['--all'], '--all requires --dry-run'],
    [['--dry-run', '--all', '--kb', 'notes'], '--all and --kb cannot be combined'],
    [['--force'], 'unknown flag: --force'],
  ])('exits 2 for %j', async (argv, message) => {
    const result = await run({ argv: ['convert', ...argv], cwd: await makeTempDir('kb-convert-') });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(`kb convert: ${message}`);
  });

  it('prints its help on stdout and exits 0', async () => {
    const result = await run({ argv: ['convert', '--help'], cwd: await makeTempDir('kb-convert-') });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/^Usage: kb convert \[options\]/);
  });
});

describe('kb convert, with a kb that is not the newest release', () => {
  it.each([
    { label: 'an older kb', lookup: { ok: true, version: '999.0.0' }, reason: /is not the newest release, 999\.0\.0/ },
    { label: 'a failed lookup', lookup: { ok: false, message: 'offline' }, reason: /could not be looked up.*offline/ },
  ] as const)('refuses $label, naming the remedy, and writes nothing', async ({ lookup, reason }) => {
    const { repo, store } = await makeLegacyStoreRepo();
    const home = await makeHome({ notes: { path: store, description: 'Team notes' } });

    const result = await run({
      argv: ['convert'],
      cwd: store,
      home,
      lookupLatestRelease: () => Promise.resolve(lookup),
    });

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toMatch(reason);
    expect(runGitInFixture(repo, 'rev-list', '--count', 'HEAD').trim()).toBe('1');
  });
});

// region | Helpers

/** Stands in for the registry lookup with a release that every kb is as new as, so that the release check passes. */
function lookupFirstRelease(): Promise<ReleaseLookup> {
  return Promise.resolve({ ok: true, version: '0.0.0' });
}

/** Creates a home directory whose user-global registry declares the given stores. */
async function makeHome(stores: Record<string, { path: string; description?: string }>): Promise<string> {
  const home = await makeTempDir('kb-cli-home-');
  const entries = Object.entries(stores).map(
    ([name, { path, description }]) =>
      `  ${name}:\n    path: ${path}\n${description === undefined ? '' : `    description: ${description}\n`}`,
  );
  await seedRegistry(getRegistryPathFor(home), `kbs:\n${entries.join('')}`);
  return home;
}

/** Clones `remote`, commits a file at `path` in the clone, and pushes the commit. */
async function pushCommitFromOtherClone(remote: string | undefined, path: string): Promise<void> {
  if (remote === undefined) throw new Error('expected the fixture to have an upstream');
  const other = await cloneFixture(remote);
  await writeFile(join(other, path), 'spec-version: 1\n', 'utf8');
  commitAll(other, `Add ${path}`);
  runGitInFixture(other, 'push', '--quiet');
}

// endregion | Helpers
