import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { commitAll, initGitRepo } from '../../test-utils/git-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { writeFiles } from '../../test-utils/write-files.ts';
import type { Finding } from '../../types.ts';
import { check } from '../check.ts';

const OBSERVATION_PATH = 'records/observations/01M8RGR080DGXHVM439037BC3H.md';
const SOURCE_PATH = 'records/sources/re-formatting--01M8QEDC0034P4T5WX0E11ZPGJ.md';

describe('check of a memex store against a base commit', () => {
  it('reports a committed provenance edit and an uncommitted source edit', async () => {
    const kbRoot = await copyFixtureStore('memex');
    initGitRepo(kbRoot);
    const base = commitAll(kbRoot, 'base');
    await replaceInFile(kbRoot, OBSERVATION_PATH, 'session: session-1', 'session: session-2');
    commitAll(kbRoot, 'edit the observation');
    await replaceInFile(kbRoot, SOURCE_PATH, 'reflows tables', 'reflows lists');

    const result = await check({ kbRoot, history: { commit: base } });

    expect(historyFindings(result.findings)).toStrictEqual([
      expect.objectContaining({ path: join(kbRoot, OBSERVATION_PATH), rule: 'history.provenance-changed' }),
      expect.objectContaining({ path: join(kbRoot, SOURCE_PATH), rule: 'history.source-changed' }),
    ]);
  });

  it('compares a store nested below its repository root', async () => {
    const repo = await makeTempDir('kb-nested-repo-');
    const kbRoot = join(repo, 'kb');
    await rename(await copyFixtureStore('memex'), kbRoot);
    initGitRepo(repo);
    const base = commitAll(repo, 'base');
    await replaceInFile(kbRoot, OBSERVATION_PATH, 'cwd: ~/repos/example', 'cwd: ~/repos/other');

    const result = await check({ kbRoot, history: { commit: base } });

    expect(historyFindings(result.findings)).toStrictEqual([
      expect.objectContaining({ rule: 'history.provenance-changed', message: expect.stringContaining('cwd') }),
    ]);
  });

  it('does not compare with a base that lacks store.yaml, such as one before the conversion', async () => {
    const kbRoot = await makeTempDir('kb-converted-');
    initGitRepo(kbRoot);
    await writeFiles(kbRoot, { 'content/events/01M8RGR080DGXHVM439037BC3H.md': '---\nsession: other\n---\n' });
    const base = commitAll(kbRoot, 'legacy');
    await rm(join(kbRoot, 'content'), { recursive: true });
    await writeFiles(kbRoot, await readDirectoryFiles(await copyFixtureStore('memex')));

    const result = await check({ kbRoot, history: { commit: base } });

    expect(historyFindings(result.findings)).toStrictEqual([]);
  });

  it('reports a base that cannot be read as not compared', async () => {
    const kbRoot = await copyFixtureStore('memex');
    initGitRepo(kbRoot);
    commitAll(kbRoot, 'base');

    const result = await check({ kbRoot, history: { commit: '0000000000000000000000000000000000000000' } });

    expect(historyFindings(result.findings)).toStrictEqual([
      expect.objectContaining({
        path: join(kbRoot, 'store.yaml'),
        rule: 'history.not-compared',
        scope: 'vault',
        severity: 'warning',
      }),
    ]);
  });

  it('reports an unavailable base as not compared, with its reason', async () => {
    const kbRoot = await copyFixtureStore('memex');

    const result = await check({ kbRoot, history: { unavailable: 'no upstream' } });

    expect(historyFindings(result.findings)).toStrictEqual([
      expect.objectContaining({ rule: 'history.not-compared', message: expect.stringContaining('no upstream') }),
    ]);
  });

  it('does not compare without a history input, or in the legacy layout', async () => {
    const memexRoot = await copyFixtureStore('memex');
    const legacyRoot = await copyFixtureStore('legacy');

    const memex = await check({ kbRoot: memexRoot });
    const legacy = await check({ kbRoot: legacyRoot, history: { unavailable: 'no upstream' } });

    expect(historyFindings([...memex.findings, ...legacy.findings])).toStrictEqual([]);
  });
});

// region | Helpers

/** Returns the findings of the `history.` rules. */
function historyFindings(findings: readonly Finding[]): Finding[] {
  return findings.filter((finding) => finding.rule.startsWith('history.'));
}

/** Replaces `search` with `replacement` in a store file, failing when the file does not contain it. */
async function replaceInFile(root: string, path: string, search: string, replacement: string): Promise<void> {
  const text = await readFile(join(root, path), 'utf8');
  if (!text.includes(search)) throw new Error(`${path} does not contain ${search}`);
  await writeFile(
    join(root, path),
    text.replace(search, () => replacement),
  );
}

// endregion | Helpers
