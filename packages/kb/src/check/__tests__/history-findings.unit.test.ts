import { join } from 'node:path';

import { openStores, type StoreSet } from '@williamthorsen/memex';
import { describe, expect, it } from 'vitest';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { findHistoryFindings } from '../history-findings.ts';

const ROOT = '/store';
const OBSERVATION_PATH = 'records/observations/01M8RGR080DGXHVM439037BC3H.md';
const SOURCE_PATH = 'records/sources/re-formatting--01M8QEDC0034P4T5WX0E11ZPGJ.md';
const ASSERTION_PATH = 'records/assertions/tooling/prettier-reflows-markdown-tables--01M6A6FT00X189XMNG7FX7ZBA5.md';

const fixture = await readDirectoryFiles(
  join(import.meta.dirname, '..', '..', 'store', '__tests__', 'fixtures', 'memex'),
);

describe(findHistoryFindings, () => {
  it('reports nothing when the working tree matches the base', async () => {
    expect(await compare(fixture)).toStrictEqual([]);
  });

  it('reports a changed, an added, and a removed provenance field of an observation, in the fields order', async () => {
    const current = editFile(fixture, OBSERVATION_PATH, (text) =>
      text
        .replace('session: session-1\n', 'session: session-2\n')
        .replace('cwd: ~/repos/example\n', '')
        .replace('repo: example/repo\n', 'repo: example/repo\nharness: claude-code\n'),
    );

    const findings = await compare(current);

    expect(findings).toStrictEqual([
      {
        path: join(ROOT, OBSERVATION_PATH),
        scope: 'note',
        rule: 'history.provenance-changed',
        severity: 'error',
        message: 'a provenance field changed since the base: session, cwd, harness',
      },
    ]);
  });

  it("accepts a change to an observation's editable fields and body", async () => {
    const current = editFile(fixture, OBSERVATION_PATH, (text) =>
      text
        .replace('title: The formatter reflowed a table', 'title: The formatter reflowed two tables')
        .replace('  - formatting\n', '  - formatting\n  - tables\n')
        .replace('  - abc1234\n', '  - abc1234\n  - def5678\n')
        .replace('impact: high', 'impact: low')
        .replace('The table lost its alignment.', 'Both tables lost their alignment.'),
    );

    expect(await compare(current)).toStrictEqual([]);
  });

  it('reports an observation whose record-type changed, at its current path', async () => {
    const movedPath = 'records/assertions/tooling/01M8RGR080DGXHVM439037BC3H.md';
    const edited = editFile(fixture, OBSERVATION_PATH, (text) =>
      text.replace('record-type: observation', 'record-type: assertion'),
    );
    const findings = await compare(moveFile(edited, OBSERVATION_PATH, movedPath));

    expect(findings).toContainEqual(
      expect.objectContaining({
        path: join(ROOT, movedPath),
        rule: 'history.provenance-changed',
        message: expect.stringContaining('record-type'),
      }),
    );
  });

  it("reports a change to a source's frontmatter and to its document", async () => {
    const frontmatter = editFile(fixture, SOURCE_PATH, (text) => text.replace('author: Jane Doe', 'author: J. Doe'));
    const document = editFile(fixture, SOURCE_PATH, (text) => text.replace('reflows tables', 'reflows lists'));

    for (const current of [frontmatter, document]) {
      expect(await compare(current)).toStrictEqual([
        expect.objectContaining({ path: join(ROOT, SOURCE_PATH), rule: 'history.source-changed', severity: 'error' }),
      ]);
    }
  });

  it('reports neither a new record nor a deleted one, nor an edit to an assertion', async () => {
    // The base lacks the observation, which is therefore new; the working tree lacks the source, which was deleted.
    const base = removeFile(fixture, OBSERVATION_PATH);
    const current = removeFile(
      editFile(fixture, ASSERTION_PATH, (text) => `${text}\nAdded.\n`),
      SOURCE_PATH,
    );

    expect(await compare(current, base)).toStrictEqual([]);
  });
});

// region | Helpers

/** Compares a working tree with a base, both given as store files and defaulting the base to the fixture. */
async function compare(
  current: Readonly<Record<string, string>>,
  base: Readonly<Record<string, string>> = fixture,
): Promise<unknown[]> {
  return findHistoryFindings({
    root: ROOT,
    current: await openMemoryStore(current),
    base: await openMemoryStore(base),
  });
}

/** Returns a copy of `files` in which the file at `path` is rewritten by `edit`. */
function editFile(
  files: Readonly<Record<string, string>>,
  path: string,
  edit: (text: string) => string,
): Record<string, string> {
  const text = files[path];
  if (text === undefined) throw new Error(`the fixture does not contain ${path}`);
  const edited = edit(text);
  if (edited === text) throw new Error(`the edit did not change ${path}`);
  return { ...files, [path]: edited };
}

/** Returns a copy of `files` in which the file at `from` is at `to`. */
function moveFile(files: Readonly<Record<string, string>>, from: string, to: string): Record<string, string> {
  const text = files[from];
  if (text === undefined) throw new Error(`the files do not contain ${from}`);
  return { ...removeFile(files, from), [to]: text };
}

/** Opens store files held in memory as a read-only store. */
function openMemoryStore(files: Readonly<Record<string, string>>): Promise<StoreSet> {
  return openStores([createMemoryFileSource(ROOT, files)]);
}

/** Returns a copy of `files` without the file at `path`. */
function removeFile(files: Readonly<Record<string, string>>, path: string): Record<string, string> {
  return Object.fromEntries(Object.entries(files).filter(([key]) => key !== path));
}

// endregion | Helpers
