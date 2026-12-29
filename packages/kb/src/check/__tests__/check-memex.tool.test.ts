import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { KbLoaderError } from '../../config/kb-loader-error.ts';
import { writeSource } from '../../sources/write-source.ts';
import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { writeFiles } from '../../test-utils/write-files.ts';
import { check } from '../check.ts';

const ASSERTION_PATH = 'records/assertions/tooling/prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5.md';
const OBSERVATION_PATH = 'records/observations/01M8RGR080DGXHVM439037BC3H.md';

describe('check in the memex layout', () => {
  it('reports no errors for the memex fixture store and returns its records as notes', async () => {
    const kbRoot = await copyFixtureStore('memex');

    const result = await check({ kbRoot });

    expect(result.layout).toBe('memex');
    expect(errorRules(result.findings)).toStrictEqual([]);
    expect(result.notes.map((note) => note.relativePath)).toContain(ASSERTION_PATH);
    expect(result.notes.every((note) => note.path === join(kbRoot, note.relativePath))).toBe(true);
  });

  it("reports memex's findings under the memex prefix, scoped to the record", async () => {
    const kbRoot = await copyFixtureStore('memex');
    await appendToBody(kbRoot, ASSERTION_PATH, 'See [[missing--01M6A6FT00X189XMNG7FX7ZZZZ]].\n');
    await replaceInFile(kbRoot, OBSERVATION_PATH, /^cwd: .*\n/m, '');

    const result = await check({ kbRoot });

    expect(result.findings).toContainEqual(
      expect.objectContaining({
        path: join(kbRoot, ASSERTION_PATH),
        rule: 'memex.unresolved-reference',
        scope: 'note',
      }),
    );
    expect(result.findings).toContainEqual(
      expect.objectContaining({ path: join(kbRoot, OBSERVATION_PATH), rule: 'memex.schema', severity: 'error' }),
    );
  });

  it('scopes a finding on a file that is not a record to the store', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await writeFiles(kbRoot, { 'records/assertions/stray.txt': 'not a record\n' });

    const result = await check({ kbRoot });

    expect(result.findings).toContainEqual(expect.objectContaining({ rule: 'memex.not-a-record', scope: 'vault' }));
  });

  it('accepts a source whose document contains text in double brackets', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await writeSource({
      storePath: kbRoot,
      source: {
        externalId: 'email:<brackets@mail.example.com>',
        date: '2026-12-02',
        author: 'Jane Doe',
        recipients: [],
        title: 'Brackets',
        document: 'Run [[ -z "$x" ]] and see [[not a link]].\n',
      },
    });

    const result = await check({ kbRoot });

    expect(errorRules(result.findings)).toStrictEqual([]);
  });

  it('reports no finding for a source whose document does not end with a newline', async () => {
    const kbRoot = await copyFixtureStore('memex');
    const written = await writeSource({
      storePath: kbRoot,
      source: {
        externalId: 'email:<unterminated@mail.example.com>',
        date: '2026-12-02',
        author: 'Jane Doe',
        recipients: [],
        title: 'Unterminated',
        document: 'Dear all,\n\nThe terms.',
      },
    });

    const result = await check({ kbRoot });

    expect(rulesFor(result.findings, written.path)).toStrictEqual([]);
    expect(errorRules(result.findings)).toStrictEqual([]);
  });

  it("runs the tag-alias lint over the records, and the paths lint over every record but a source's", async () => {
    const kbRoot = await copyFixtureStore('memex');
    await writeFiles(kbRoot, { '.kb/tag-aliases.yaml': 'aliases:\n  formatting: [fmt]\n' });
    await replaceInFile(kbRoot, ASSERTION_PATH, '  - formatting\n', '  - fmt\n');
    await appendToBody(kbRoot, ASSERTION_PATH, 'Stored at /Users/someone/notes.\n');
    await writeSource({
      storePath: kbRoot,
      source: {
        externalId: 'email:<path@mail.example.com>',
        date: '2026-12-02',
        author: 'Jane Doe',
        recipients: [],
        title: 'Path',
        document: 'Saved to /Users/someone/inbox.\n',
      },
    });

    const result = await check({ kbRoot });

    expect(rulesFor(result.findings, join(kbRoot, ASSERTION_PATH))).toEqual(
      expect.arrayContaining(['tag-alias', 'paths.user-home']),
    );
    expect(result.findings.filter((finding) => finding.rule === 'paths.user-home')).toHaveLength(1);
  });

  it('reads the taxonomy against the folders under records/assertions/', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await writeFiles(kbRoot, { '.kb/taxonomy.yaml': 'domains:\n  tooling: Tools.\n' });

    const declared = await check({ kbRoot });
    await writeFiles(kbRoot, { '.kb/taxonomy.yaml': 'domains:\n  other: Other.\n' });
    const undeclared = await check({ kbRoot });

    expect(declared.findings.filter((finding) => finding.rule.startsWith('taxonomy.'))).toStrictEqual([]);
    expect(undeclared.findings).toContainEqual(
      expect.objectContaining({ rule: 'taxonomy.undeclared', message: expect.stringContaining('"tooling"') }),
    );
  });

  it('takes the scope and visibility from store.yaml and warns about targets and exclude', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await writeFiles(kbRoot, { '.kb/config.yaml': "kind: domain\ntargets: ['records/**/*.md']\nexclude: []\n" });

    const result = await check({ kbRoot });

    expect(result.config.scope).toBe('Records that the reader tests read in the memex layout.');
    expect(result.findings.map((finding) => finding.rule)).not.toContain('config.scope-missing');
    expect(
      result.findings.filter((finding) => finding.rule === 'config.targets-ignored').map((finding) => finding.message),
    ).toStrictEqual([expect.stringContaining('`targets`'), expect.stringContaining('`exclude`')]);
  });

  it('throws a KbLoaderError for a store.yaml that memex cannot read', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await rm(join(kbRoot, 'store.yaml'));
    await writeFile(join(kbRoot, 'store.yaml'), 'spec-version: [\n');

    await expect(check({ kbRoot })).rejects.toBeInstanceOf(KbLoaderError);
  });
});

// region | Helpers

/** Appends a line to the end of a record file's body. */
async function appendToBody(root: string, path: string, line: string): Promise<void> {
  const content = await readFile(join(root, path), 'utf8');
  await writeFile(join(root, path), `${content}\n${line}`);
}

/** Lists the rules of the error-severity findings. */
function errorRules(findings: ReadonlyArray<{ rule: string; severity: string }>): string[] {
  return findings.filter((finding) => finding.severity === 'error').map((finding) => finding.rule);
}

/** Replaces the first match of `pattern` in a store file. */
async function replaceInFile(root: string, path: string, pattern: string | RegExp, replacement: string): Promise<void> {
  const content = await readFile(join(root, path), 'utf8');
  await writeFile(
    join(root, path),
    content.replace(pattern, () => replacement),
  );
}

/** Lists the rules of the findings against one file. */
function rulesFor(findings: ReadonlyArray<{ path: string; rule: string }>, path: string): string[] {
  return findings.filter((finding) => finding.path === path).map((finding) => finding.rule);
}

// endregion | Helpers
