import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import process from 'node:process';

import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { pathExists } from '../../filesystem/exists.ts';
import {
  ALIASES_FILE,
  CI_WORKFLOW_FILE,
  CLAUDE_MEMORY_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  GITIGNORE_FILE,
  LEFTHOOK_FILE,
  PREFERENCES_FILE,
  PRETTIER_CONFIG_FILE,
  README_FILE,
  SOURCES_DIR,
  SOURCES_GITATTRIBUTES_FILE,
} from '../../layout/index.ts';
import { makeFakeGit } from '../../test-utils/make-fake-git.ts';
import { makeFakeLefthook } from '../../test-utils/make-fake-lefthook.ts';
import { makeLefthookCommonDir } from '../../test-utils/make-lefthook-common-dir.ts';
import { DECLARED_CONFIG, makeMemexStore, makeStore } from '../../test-utils/make-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { isRecord } from '../../type-guards.ts';
import { run } from '../run.ts';

describe('kb scaffold', () => {
  it('writes the memex set into a store in the memex layout, without content/', async () => {
    const store = await makeMemexStore();

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(await pathExists(join(store, README_FILE))).toBe(true);
    expect(await pathExists(join(store, 'records/sources/.gitattributes'))).toBe(true);
    expect(await pathExists(join(store, CONTENT_DIR))).toBe(false);
  });

  it('writes every canonical file that a bare store lacks', async () => {
    const store = await makeStore({});

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(result.exitCode).toBe(0);
    for (const path of [
      EDITORCONFIG_FILE,
      GITIGNORE_FILE,
      CONFIG_FILE,
      ALIASES_FILE,
      PRETTIER_CONFIG_FILE,
      LEFTHOOK_FILE,
      CI_WORKFLOW_FILE,
      PREFERENCES_FILE,
      CLAUDE_MEMORY_FILE,
      README_FILE,
      CONTENT_DIR,
      EVENTS_DIR,
    ]) {
      expect(await pathExists(join(store, path))).toBe(true);
    }
  });

  it('reports each canonical path and what it did about it', async () => {
    const store = await makeStore({ [CONFIG_FILE]: 'targets: []\n' });

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(result.stdout).toBe(
      `Scaffolded knowledge base at ${store}\n` +
        `  created  ${EDITORCONFIG_FILE}\n` +
        `  created  ${GITIGNORE_FILE}\n` +
        `  present  ${CONFIG_FILE}\n` +
        `  created  ${ALIASES_FILE}\n` +
        `  created  ${PRETTIER_CONFIG_FILE}\n` +
        `  created  ${LEFTHOOK_FILE}\n` +
        `  created  ${CI_WORKFLOW_FILE}\n` +
        `  created  ${PREFERENCES_FILE}\n` +
        `  created  ${CLAUDE_MEMORY_FILE}\n` +
        `  created  ${README_FILE}\n` +
        `  created  ${SOURCES_GITATTRIBUTES_FILE}\n` +
        `  created  ${CONTENT_DIR}/\n` +
        `  created  ${EVENTS_DIR}/\n` +
        `  created  ${SOURCES_DIR}/\n` +
        'Shared hooks: not refreshed, the store is not in a git repository\n',
    );
  });

  it('leaves an existing canonical file untouched', async () => {
    const store = await makeStore({ [CONFIG_FILE]: 'targets: []\n' });

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(await readFile(join(store, CONFIG_FILE), 'utf8')).toBe('targets: []\n');
  });

  it('replaces an existing managed file under --force', async () => {
    const store = await makeStore({ [LEFTHOOK_FILE]: 'pre-commit: {}\n' });

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--force'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(`replaced ${LEFTHOOK_FILE}`);
    expect(await readFile(join(store, LEFTHOOK_FILE), 'utf8')).toContain('remotes:');
  });

  it('leaves the store config as found under --force', async () => {
    const store = await makeStore({});

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--force'], cwd: store });

    expect(result.stdout).toContain(`present  ${CONFIG_FILE}`);
    expect(await readFile(join(store, CONFIG_FILE), 'utf8')).toBe(DECLARED_CONFIG);
  });

  it('declares a registered store name as the project slug', async () => {
    const store = await makeStore({});
    const home = await makeTempDir('kb-scaffold-home-');
    await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${store}\n`);

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--kb', 'mirror'], cwd: store, home });

    expect(await readSlug(store)).toBe('mirror');
  });

  it("declares an unregistered store's main worktree name as the project slug", async () => {
    const store = await makeStore({});
    const git = makeFakeGit({ findCommonDir: { ok: true, value: '/repos/notes-kb/.git' } });

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store, git });

    expect(await readSlug(store)).toBe('notes-kb');
  });

  it("declares an unregistered store's directory name as the slug outside a repository", async () => {
    const store = await makeStore({});

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store, git: makeFakeGit() });

    expect(await readSlug(store)).toBe(basename(store));
  });

  it('writes the declared scope into the README', async () => {
    const store = await makeStore({});

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store, git: makeFakeGit() });

    expect(await readFile(join(store, README_FILE), 'utf8')).toContain('Notes for a test store.');
  });

  it("writes a memex store's scope from store.yaml into the README", async () => {
    const store = await makeMemexStore({
      'store.yaml': 'spec-version: 1\nscope: Notes from store.yaml.\n',
      '.kb/config.yaml': '',
    });

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store, git: makeFakeGit() });

    expect(await readFile(join(store, README_FILE), 'utf8')).toContain('Notes from store.yaml.');
  });

  it('writes nothing on a second run', async () => {
    const store = await makeStore({});

    await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });
    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('created');
    expect(result.stdout).not.toContain('replaced');
  });

  it('back-fills a store named with --kb from outside it', async () => {
    const store = await makeStore({});
    const home = await makeTempDir('kb-scaffold-home-');
    await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${store}\n`);
    const elsewhere = await makeTempDir('kb-scaffold-elsewhere-');

    const result = await run({
      lefthook: makeFakeLefthook(),
      argv: ['scaffold', '--kb', 'mirror'],
      cwd: elsewhere,
      home,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('"mirror"');
    expect(await pathExists(join(store, CONFIG_FILE))).toBe(true);
  });

  it("exits 2 when a .kb/ directory isn't found", async () => {
    const empty = await makeTempDir('kb-scaffold-empty-');

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: empty });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('no .kb/');
    expect(await pathExists(join(empty, CONFIG_FILE))).toBe(false);
  });

  it('exits 2 for a --kb name that is not registered', async () => {
    const store = await makeStore({});

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--kb', 'absent'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('does not match any registered knowledge base');
  });

  it("exits 2 for a registered path that doesn't contain a .kb/, writing nothing there", async () => {
    const bare = await makeTempDir('kb-scaffold-bare-');
    const home = await makeTempDir('kb-scaffold-home-');
    await seedRegistry(getRegistryPathFor(home), `kbs:\n  phantom:\n    path: ${bare}\n`);

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--kb', 'phantom'], cwd: bare, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('kb create');
    expect(await pathExists(join(bare, CONFIG_FILE))).toBe(false);
  });

  it('refuses a store marked readonly by the registry', async () => {
    const store = await makeStore({});
    const home = await makeReadonlyHome(store);

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--kb', 'mirror'], cwd: store, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('readonly');
    expect(await pathExists(join(store, ALIASES_FILE))).toBe(false);
  });

  it('refuses a readonly store discovered from inside it', async () => {
    const store = await makeStore({});
    const home = await makeReadonlyHome(store);

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('readonly');
    expect(await pathExists(join(store, ALIASES_FILE))).toBe(false);
  });

  it('accepts the equals form of --kb', async () => {
    const store = await makeStore({});
    const home = await makeTempDir('kb-scaffold-home-');
    await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${store}\n`);

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--kb=mirror'], cwd: store, home });

    expect(result.exitCode).toBe(0);
  });

  it('exits 2 for an unknown flag', async () => {
    const store = await makeStore({});

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--merge'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('unknown flag');
  });

  it('exits 2 for a positional argument', async () => {
    const store = await makeStore({});

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', 'init'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('unexpected argument');
  });

  it('prints help for scaffold --help', async () => {
    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold', '--help'], cwd: process.cwd() });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: kb scaffold');
  });

  it('reports a refresh of the shared hooks in a clone whose hooks are installed', async () => {
    const store = await makeStore({});
    const git = makeFakeGit({ findCommonDir: { ok: true, value: await makeLefthookCommonDir({ installed: true }) } });
    const lefthook = makeFakeLefthook({ ok: true, output: '' });

    const result = await run({ argv: ['scaffold'], cwd: store, git, lefthook });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/\nShared hooks: refreshed\n$/);
    expect(result.stderr).toBe('');
    expect(lefthook.calls).toEqual([store]);
  });

  it('warns on stderr and exits 0 when the refresh fails', async () => {
    const store = await makeStore({});
    const git = makeFakeGit({ findCommonDir: { ok: true, value: await makeLefthookCommonDir({ installed: true }) } });
    const lefthook = makeFakeLefthook({ ok: false, message: 'lefthook is not on PATH' });

    const result = await run({ argv: ['scaffold'], cwd: store, git, lefthook });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('Shared hooks');
    expect(result.stderr).toBe('kb scaffold: shared hooks not refreshed: lefthook is not on PATH\n');
  });

  it('reports a skipped refresh in a clone whose hooks are not installed', async () => {
    const store = await makeStore({});
    const git = makeFakeGit({ findCommonDir: { ok: true, value: await makeLefthookCommonDir({ installed: false }) } });

    const result = await run({ argv: ['scaffold'], cwd: store, git, lefthook: makeFakeLefthook() });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/\nShared hooks: not refreshed, lefthook hooks are not installed in this clone\n$/);
  });

  it('lists scaffold in the top-level help', async () => {
    const result = await run({ argv: [], cwd: process.cwd() });

    expect(result.stdout).toContain('scaffold');
  });
});

describe('kb scaffold, on a store that requires a higher writer level', () => {
  it('refuses with exit 2, naming the required level, and writes nothing', async () => {
    const store = await makeMemexStore();
    await requireHigherWriterLevel(store);

    const result = await run({ lefthook: makeFakeLefthook(), argv: ['scaffold'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('requires writer level');
    expect(await pathExists(join(store, README_FILE))).toBe(false);
  });
});

// region | Helpers

/** Reads the `project.slug` that a store's `.agents/preferences.yaml` declares. */
async function readSlug(storePath: string): Promise<unknown> {
  const preferences: unknown = parse(await readFile(join(storePath, PREFERENCES_FILE), 'utf8'));
  return isRecord(preferences) && isRecord(preferences['project']) ? preferences['project']['slug'] : undefined;
}

/** Creates an isolated home registering `storePath` as a readonly KB named `mirror`; returns the home dir. */
async function makeReadonlyHome(storePath: string): Promise<string> {
  const home = await makeTempDir('kb-scaffold-home-');
  await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${storePath}\n    readonly: true\n`);
  return home;
}

// endregion | Helpers
