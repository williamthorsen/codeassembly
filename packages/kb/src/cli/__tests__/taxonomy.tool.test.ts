import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { check } from '../../check/check.ts';
import { pathExists } from '../../filesystem/exists.ts';
import { TAXONOMY_FILE } from '../../layout/index.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { makeStore } from '../../test-utils/make-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { run } from '../run.ts';

const VALID =
  '---\ntitle: A\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\n---\n\nBody.\n';

/** An assertion that memex reads and that `kb` refuses, because it does not contain `tags` or `updated-at`. */
const BROKEN_MEMEX_ASSERTION =
  '---\nid: 01M8Z0000000000000000000AB\nrecord-type: assertion\ntitle: Broken\ncreated-at: 2026-12-01\n---\n\nBody.\n';

const POPULATED = {
  'content/assertions/engineering/tooling/versioning/Releases.md': VALID,
  'content/assertions/languages/Rust.md': VALID,
  'content/events/01JABC.md': VALID,
};

describe('kb taxonomy init', () => {
  it("declares the folders of a memex store's assertions, including one that does not map onto the model", async () => {
    const store = await copyFixtureStore('memex');
    await mkdir(join(store, 'records/assertions/languages/rust'), { recursive: true });
    await writeFile(
      join(store, 'records/assertions/languages/rust/broken--01M8Z0000000000000000000AB.md'),
      BROKEN_MEMEX_ASSERTION,
    );

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(await readTaxonomy(store)).toBe('provisional:\n  languages:\n  languages/rust:\n  tooling:\n');
  });

  it('declares every folder containing notes and each of its ancestors', async () => {
    const store = await makeStore(POPULATED);

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(await readTaxonomy(store)).toBe(
      'provisional:\n  engineering:\n  engineering/tooling:\n  engineering/tooling/versioning:\n  languages:\n',
    );
  });

  it('leaves the back-filled store without taxonomy findings', async () => {
    const store = await makeStore(POPULATED);

    await run({ argv: ['taxonomy', 'init'], cwd: store });
    const { findings } = await check({ kbRoot: store });

    expect(findings.filter((finding) => finding.rule.startsWith('taxonomy.'))).toEqual([]);
  });

  it('reports the domain count that it declared', async () => {
    const store = await makeStore(POPULATED);

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.stdout).toBe(`declared 4 domains in ${TAXONOMY_FILE}\n`);
  });

  it('refuses a store that already declares a taxonomy', async () => {
    const store = await makeStore({ ...POPULATED, [TAXONOMY_FILE]: 'domains:\n  languages: Languages\n' });

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--merge');
    expect(await readTaxonomy(store)).toBe('domains:\n  languages: Languages\n');
  });

  it('adds only the absent domains under --merge', async () => {
    const store = await makeStore({ ...POPULATED, [TAXONOMY_FILE]: 'domains:\n  languages: Languages\n' });

    const result = await run({ argv: ['taxonomy', 'init', '--merge'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(await readTaxonomy(store)).toBe(
      'domains:\n  languages: Languages\nprovisional:\n  engineering:\n  engineering/tooling:\n  engineering/tooling/versioning:\n',
    );
  });

  it('is a no-op on a second --merge run', async () => {
    const store = await makeStore(POPULATED);

    await run({ argv: ['taxonomy', 'init'], cwd: store });
    const first = await readTaxonomy(store);
    const result = await run({ argv: ['taxonomy', 'init', '--merge'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('already declares every derived domain');
    expect(await readTaxonomy(store)).toBe(first);
  });

  it('merges into a taxonomy whose block header has nothing under it', async () => {
    const store = await makeStore({
      ...POPULATED,
      [TAXONOMY_FILE]: 'domains:\n  languages: Languages\nprovisional:\n',
    });

    const result = await run({ argv: ['taxonomy', 'init', '--merge'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(await readTaxonomy(store)).toBe(
      'domains:\n  languages: Languages\nprovisional:\n  engineering:\n  engineering/tooling:\n  engineering/tooling/versioning:\n',
    );
  });

  it('refuses a store marked readonly by the registry', async () => {
    const store = await makeStore(POPULATED);
    const home = await makeReadonlyHome(store);

    const result = await run({ argv: ['taxonomy', 'init', '--kb', 'mirror'], cwd: store, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('readonly');
    await expect(readTaxonomy(store)).rejects.toThrow(/ENOENT/);
  });

  it('refuses a readonly store discovered from inside it', async () => {
    const store = await makeStore(POPULATED);
    const home = await makeReadonlyHome(store);

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('readonly');
    await expect(readTaxonomy(store)).rejects.toThrow(/ENOENT/);
  });

  it('writes to a discovered store that the registry does not mark readonly', async () => {
    const store = await makeStore(POPULATED);
    const home = await makeTempDir('kb-taxonomy-home-');
    await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${store}\n`);

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store, home });

    expect(result.exitCode).toBe(0);
  });

  it("writes nothing for a store whose assertion folders don't contain any notes", async () => {
    const store = await makeStore({ 'content/assertions/Loose.md': VALID });

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('the assertion folders do not contain any notes');
    await expect(readTaxonomy(store)).rejects.toThrow(/ENOENT/);
  });

  it('exits 2 when the existing taxonomy is malformed', async () => {
    const store = await makeStore({ ...POPULATED, [TAXONOMY_FILE]: 'domains: [unterminated\n' });

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('taxonomy.yaml');
  });

  it("exits 2 when a .kb/ directory isn't found", async () => {
    const empty = await makeTempDir('kb-taxonomy-empty-');

    const result = await run({ argv: ['taxonomy', 'init'], cwd: empty });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('no .kb/');
  });

  it('exits 2 for an unknown subcommand', async () => {
    const store = await makeStore(POPULATED);

    const result = await run({ argv: ['taxonomy', 'backfill'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('unknown subcommand');
  });

  it("exits 2 when a subcommand isn't given", async () => {
    const store = await makeStore(POPULATED);

    const result = await run({ argv: ['taxonomy'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('no subcommand');
  });

  it('exits 2 for an unknown flag', async () => {
    const store = await makeStore(POPULATED);

    const result = await run({ argv: ['taxonomy', 'init', '--force'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('unknown flag');
  });

  it('prints help for taxonomy --help', async () => {
    const result = await run({ argv: ['taxonomy', '--help'], cwd: process.cwd() });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Usage: kb taxonomy init');
  });

  it('lists taxonomy in the top-level help', async () => {
    const result = await run({ argv: [], cwd: process.cwd() });

    expect(result.stdout).toContain('taxonomy');
  });
});

describe('kb taxonomy init, on a store that requires a higher writer level', () => {
  it('refuses with exit 2, naming the required level, and writes nothing', async () => {
    const store = await makeStore(POPULATED);
    await requireHigherWriterLevel(store);

    const result = await run({ argv: ['taxonomy', 'init'], cwd: store });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('requires writer level');
    expect(await pathExists(join(store, TAXONOMY_FILE))).toBe(false);
  });
});

// region | Helpers

/** Creates an isolated home registering `storePath` as a readonly KB named `mirror`; returns the home dir. */
async function makeReadonlyHome(storePath: string): Promise<string> {
  const home = await makeTempDir('kb-taxonomy-home-');
  await seedRegistry(getRegistryPathFor(home), `kbs:\n  mirror:\n    path: ${storePath}\n    readonly: true\n`);
  return home;
}

/** Reads the store's taxonomy file as raw text, so that a test can assert on formatting rather than parsed content. */
function readTaxonomy(storePath: string): Promise<string> {
  return readFile(join(storePath, TAXONOMY_FILE), 'utf8');
}

// endregion | Helpers
