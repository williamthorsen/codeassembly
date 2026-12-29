import { appendFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { KbLoaderError } from '../../config/kb-loader-error.ts';
import { writeSource } from '../../sources/write-source.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { makeFakeGit } from '../../test-utils/make-fake-git.ts';
import { DECLARED_CONFIG, makeStore } from '../../test-utils/make-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { check } from '../check.ts';

const LINKS_TO_SCRATCH =
  '---\ntitle: Kept\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\n---\n\nSee [[Scratch]].\n';

const VALID =
  '---\ntitle: A\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\n---\n\nBody.\n';

describe(check, () => {
  it('checks a store in the memex layout through the memex branch', async () => {
    const kbRoot = await copyFixtureStore('memex');

    const result = await check({ kbRoot });

    expect(result.layout).toBe('memex');
  });

  it('returns both enumerated notes and findings for a content-scoped store', async () => {
    const root = await makeStore({
      'content/Clean.md': VALID,
      'content/Bad.md':
        '---\ntitle: Bad\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\n---\n\nSee [[Nonexistent]].\n',
    });

    const result = await check({ kbRoot: root });

    expect(result.notes.map((entry) => entry.relativePath).toSorted()).toEqual(['content/Bad.md', 'content/Clean.md']);
    expect(result.findings.map((finding) => finding.rule)).toContain('wikilinks.unresolved');
    expect(result.config.targets).toEqual(['content/**/*.md']);
  });

  it('reports what the store config leaves undeclared against its config file', async () => {
    const root = await makeStore({ 'content/Clean.md': VALID, '.kb/config.yaml': 'kind: project\n' });

    const result = await check({ kbRoot: root });

    const configFindings = result.findings.filter((finding) => finding.rule.startsWith('config.'));
    expect(configFindings.map((finding) => finding.rule)).toEqual(['config.scope-missing', 'config.repo-missing']);
    expect(configFindings.every((finding) => finding.path === join(root, '.kb', 'config.yaml'))).toBe(true);
  });

  it("doesn't validate frontmatter, even for an incomplete note", async () => {
    const root = await makeStore({
      'content/Incomplete.md': '---\ntitle: Bad\nrecordType: assertion\ncreated: 2026-05-01\ntags: [x]\n---\n\nBody.\n',
    });

    const result = await check({ kbRoot: root });

    expect(result.findings.every((finding) => !finding.rule.startsWith('frontmatter.'))).toBe(true);
  });

  it('honors a config.yaml targets override beyond the content/ default', async () => {
    const root = await makeStore({
      'notes/Top.md': VALID,
      'content/Ignored.md': VALID,
    });
    await writeFile(join(root, '.kb', 'config.yaml'), 'targets:\n  - "notes/**/*.md"\n', 'utf8');

    const result = await check({ kbRoot: root });

    expect(result.notes.map((entry) => entry.relativePath)).toEqual(['notes/Top.md']);
    expect(result.config.targets).toEqual(['notes/**/*.md']);
  });

  it('runs the tag-alias lint using the store aliases', async () => {
    const aliased = VALID.replace('tags: [x]', 'tags: [vcs]');
    const root = await makeStore({ 'content/Aliased.md': aliased });
    await writeFile(join(root, '.kb', 'tag-aliases.yaml'), 'aliases:\n  git: [vcs]\n', 'utf8');

    const result = await check({ kbRoot: root });

    expect(result.findings.map((finding) => finding.rule)).toContain('tag-alias');
  });

  it('reports a basename collision once as a warning', async () => {
    const root = await makeStore({
      'content/Foo.md': VALID,
      'content/sub/Foo.md': VALID,
    });

    const result = await check({ kbRoot: root });

    const collisions = result.findings.filter((finding) => finding.rule === 'wikilinks.basename');
    expect(collisions).toHaveLength(1);
    expect(collisions[0]?.severity).toBe('warning');
  });

  it('flags a hardcoded home path via the paths lint', async () => {
    const root = await makeStore({ 'content/Path.md': VALID.replace('Body.', 'Run /Users/bob/tool now.') });

    const result = await check({ kbRoot: root });

    expect(result.findings.map((finding) => finding.rule)).toContain('paths.user-home');
  });

  it('propagates a KbLoaderError when config.yaml is malformed', async () => {
    const root = await makeStore({ 'content/Note.md': VALID });
    await writeFile(join(root, '.kb', 'config.yaml'), 'targets: [unterminated\n', 'utf8');

    await expect(check({ kbRoot: root })).rejects.toBeInstanceOf(KbLoaderError);
  });

  it('matches a full-tree walk on an all-content fixture', async () => {
    const root = await makeStore({
      'content/Top.md': VALID,
      'content/sub/Nested.md': VALID,
      'content/2026-05-29/Dated.md': VALID,
    });

    const result = await check({ kbRoot: root });

    expect(result.notes.map((entry) => entry.relativePath).toSorted()).toEqual([
      'content/2026-05-29/Dated.md',
      'content/Top.md',
      'content/sub/Nested.md',
    ]);
  });
});

describe(`${check.name} under git`, () => {
  it('drops a gitignored note as a wikilink target, so a link pointing at it goes unresolved', async () => {
    const root = await makeStore({
      'content/Kept.md': LINKS_TO_SCRATCH,
      'content/local/Scratch.md': VALID,
    });
    const git = makeFakeGit({ listScope: new Set(['content/Kept.md']) });

    const result = await check({ kbRoot: root, git });

    expect(result.notes.map((note) => note.relativePath)).toEqual(['content/Kept.md']);
    expect(result.findings.map((finding) => finding.rule)).toContain('wikilinks.unresolved');
  });
});

describe(`${check.name} resolving store-qualified links`, () => {
  it('resolves a link from a private store into a shared one', async () => {
    const target = await makeStore({ 'content/Shared assertion.md': VALID, '.kb/config.yaml': 'visibility: shared\n' });
    const source = await makeStore({ 'content/Journal.md': linksTo('fde:Shared assertion') });
    const home = await seedHome({ fde: target });

    const result = await check({ kbRoot: source, home });

    expect(result.findings).toEqual([]);
  });

  it('reports a link from a shared store into a private one', async () => {
    const target = await makeStore({ 'content/Secret.md': VALID, '.kb/config.yaml': 'visibility: private\n' });
    const source = await makeStore({
      'content/Assertion.md': linksTo('journal:Secret'),
      '.kb/config.yaml': `${DECLARED_CONFIG}visibility: shared\n`,
    });
    const home = await seedHome({ journal: target });

    const result = await check({ kbRoot: source, home });

    expect(wikilinkRulesIn(result.findings)).toEqual(['wikilinks.disallowed-store']);
  });

  it('reports a registry that will not load as one vault-scoped finding', async () => {
    const source = await makeStore({ 'content/Journal.md': linksTo('fde:Shared assertion') });
    const home = await makeTempDir('kb-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs: [not-a-map\n');

    const result = await check({ kbRoot: source, home });

    // The whole list, not a filtered one: A per-link finding here would claim the store is unregistered, which a
    // run that didn't read the registry cannot know.
    expect(result.findings.map((finding) => finding.rule)).toEqual(['wikilinks.registry-unloadable']);
    expect(result.findings[0]?.scope).toBe('vault');
  });

  it("doesn't read the registry, and reports nothing, for a store whose links don't qualify any store", async () => {
    const source = await makeStore({ 'content/Journal.md': VALID });
    const home = await makeTempDir('kb-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs: [not-a-map\n');

    const result = await check({ kbRoot: source, home });

    expect(result.findings).toEqual([]);
  });

  it('validates source records and their citations without linting their verbatim bodies', async () => {
    const root = await makeStore({});
    const home = await makeTempDir('kb-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs: [not-a-map\n');
    const { link, path } = await writeSource({
      storePath: root,
      source: {
        externalId: 'email:<abc@mail.example.com>',
        date: '2026-12-01',
        author: 'sender@example.com',
        recipients: [],
        document: 'See [[Nowhere]], [[other:Elsewhere]], and /Users/someone/terms.\n',
      },
    });
    await writeFile(
      join(root, 'content', 'Citing.md'),
      `---\ntitle: Citing\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\nsources: ['${link}', '[[source-missing]]']\n---\n\nBody.\n`,
      'utf8',
    );

    const clean = await check({ kbRoot: root, home });
    expect(clean.findings.map((finding) => finding.rule)).toEqual(['sources.citation-unresolved']);

    await appendFile(path, 'An edit.\n', 'utf8');
    const edited = await check({ kbRoot: root, home });
    expect(edited.findings.map((finding) => finding.rule)).toContain('sources.body-changed');
  });
});

// region | Helpers

/** Builds a note body whose sole wikilink names `target`. */
function linksTo(target: string): string {
  return `---\ntitle: Kept\nrecordType: assertion\ncreated: 2026-05-01\nupdated: 2026-05-01\ntags: [x]\n---\n\nSee [[${target}]].\n`;
}

/** Creates a home directory whose user-global registry declares the given `name → store path` entries. */
async function seedHome(stores: Record<string, string>): Promise<string> {
  const home = await makeTempDir('kb-home-');
  const entries = Object.entries(stores)
    .map(([name, path]) => `  ${name}:\n    path: ${path}\n`)
    .join('');
  await seedRegistry(getRegistryPathFor(home), `kbs:\n${entries}`);
  return home;
}

/** Lists the `wikilinks.*` rule codes in a finding set, leaving out the findings that describe the store itself. */
function wikilinkRulesIn(findings: readonly { rule: string }[]): string[] {
  return findings.map((finding) => finding.rule).filter((rule) => rule.startsWith('wikilinks.'));
}

// endregion | Helpers
