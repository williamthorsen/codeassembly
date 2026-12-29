import { join } from 'node:path';

import { openStores } from '@williamthorsen/memex';
import { describe, expect, it } from 'vitest';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { convertStore } from '../convert-store.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';
import type { StoreConversion } from '../types.ts';

const FIXTURE = join(import.meta.dirname, 'fixtures', 'legacy');
const OBSERVATION_IDS = ['01M8RGR080DGXHVM439037BC3H', '01M8V89GP0MGJ8TB1X8118K39T'];
const SOURCE = 'content/sources/source-ad730fed3ecfb32e23026a55.md';

describe(convertStore, () => {
  it('converts the fixture into a store that memex validates without an error', async () => {
    const { converted } = await convertFixture();
    const stores = await openStores([createMemoryFileSource('/converted', converted)]);

    const errors = (await stores.validate()).filter((finding) => finding.severity === 'error');
    expect(errors).toStrictEqual([]);
  });

  it('keeps every observation id, and every reference and body link resolves', async () => {
    const { converted } = await convertFixture();
    const stores = await openStores([createMemoryFileSource('/converted', converted)]);

    expect(stores.list({ recordType: 'observation' }).map((record) => record.id)).toStrictEqual(OBSERVATION_IDS);
    const links = stores.list().flatMap((record) => stores.links(record.id));
    expect(links.length).toBeGreaterThan(6);
    for (const link of links) expect(stores.get(link.targetId), link.targetId).toBeDefined();
    expect((await stores.validate()).filter((finding) => finding.code === 'unresolved-reference')).toStrictEqual([]);
  });

  it('keeps the body of a source that contains double brackets byte for byte', async () => {
    const { files, converted } = await convertFixture();
    const tailOf = (text: string): string => text.slice(text.indexOf('\n---\n') + 4);

    const path = Object.keys(converted).find((key) => key.startsWith('records/sources/') && key.endsWith('.md'));
    expect(tailOf(converted[path ?? ''] ?? '')).toBe(tailOf(files[SOURCE] ?? ''));
    expect(files[SOURCE]).toContain('[[double brackets]]');
  });

  it('declares has-slug rather than slug in store.yaml, and deletes .kb/schema.yaml', async () => {
    const { conversion, converted } = await convertFixture();

    expect(conversion.writes['store.yaml']).toContain('has-slug: false');
    expect(conversion.writes['store.yaml']).not.toMatch(/^\s*slug:/m);
    expect(conversion.deletions).toStrictEqual(['.kb/schema.yaml']);
    expect(converted).not.toHaveProperty('.kb/schema.yaml');
  });

  it('moves every file under content/ to records/ and leaves content/ empty', async () => {
    const { conversion, converted } = await convertFixture();

    expect(conversion.moves.every((move) => move.from.startsWith('content/') && move.to.startsWith('records/'))).toBe(
      true,
    );
    expect(Object.keys(converted).filter((path) => path.startsWith('content/'))).toStrictEqual([]);
  });

  it('reports every refusal of a store at once', async () => {
    const result = await convertStore({
      files: createMemoryFileSource('/store', {
        '.kb/config.yaml': 'kind: domain\n',
        'content/assertions/A.md': assertion('A', ['supersedes: content/assertions/B.md'], 'See [[Missing]].'),
        'content/assertions/B.md': assertion('B', ['superseded-by: content/assertions/C.md']),
        'content/assertions/C.md': assertion('C', [], 'See [[Dup]] and [[fde:Note]].'),
        'content/assertions/Dup.md': assertion('Dup'),
        'content/assertions/sub/Dup.md': assertion('Dup'),
        'content/assertions/Emoji.md': assertion('🎉'),
        'content/assertions/Untitled.md': '---\nrecordType: assertion\n---\n',
      }),
      id: 'store',
      title: 'Store',
      mintId: createSequentialMinter(),
    });

    expect(result.ok).toBe(false);
    const reasons = result.ok ? [] : result.refusals.map((refusal) => `${refusal.path}: ${refusal.reason}`);
    expect(reasons).toStrictEqual([
      expect.stringMatching(/^content\/assertions\/Untitled\.md: the record does not parse/),
      '.kb/config.yaml: the store does not declare a scope, which store.yaml requires',
      'content/assertions/Emoji.md: the title "🎉" does not yield a slug',
      'content/assertions/A.md: supersedes names content/assertions/B.md, whose superseded-by names content/assertions/C.md',
      'content/assertions/A.md: the link [[Missing]] does not resolve to a file',
      'content/assertions/C.md: the link [[Dup]] resolves to 2 files',
      'content/assertions/C.md: the link [[fde:Note]] names the store fde',
    ]);
  });

  it('refuses a conversion that memex validation reports an error on', async () => {
    const result = await convertStore({
      files: createMemoryFileSource('/store', {
        '.kb/config.yaml': 'scope: A store.\n',
        'content/assertions/A.md': assertion('A', [], 'An escaped \\[[link]] stays as written.'),
      }),
      id: 'store',
      title: 'Store',
      mintId: createSequentialMinter(),
    });

    expect(result).toStrictEqual({
      ok: false,
      refusals: [
        {
          path: 'records/assertions/a--01KDVDNA000000000000000001.md',
          reason: expect.stringMatching(/^unresolved-reference: /),
        },
      ],
    });
  });
});

// region | Helpers

/** Returns a store's files once `conversion` is applied to them. */
function applyConversion(files: Readonly<Record<string, string>>, conversion: StoreConversion): Record<string, string> {
  const removed = new Set([...conversion.moves.map((move) => move.from), ...conversion.deletions]);
  const kept = Object.entries(files).filter(([path]) => !removed.has(path));
  const moved = conversion.moves.map(({ from, to }): [string, string] => [to, files[from] ?? '']);
  return { ...Object.fromEntries([...kept, ...moved]), ...conversion.writes };
}

/** Builds a legacy assertion file, created and updated on 2026-01-01, with further frontmatter lines and a body. */
function assertion(title: string, lines: readonly string[] = [], body = ''): string {
  const head = ['---', 'recordType: assertion', `title: ${title}`, 'created: 2026-01-01', 'updated: 2026-01-01'];
  return [...head, 'tags: []', ...lines, '---', '', body, ''].join('\n');
}

/** Converts the fixture store with a sequential minter and returns its files before and after. */
async function convertFixture(): Promise<{
  files: Record<string, string>;
  conversion: StoreConversion;
  converted: Record<string, string>;
}> {
  const files = await readDirectoryFiles(FIXTURE);
  const result = await convertStore({
    files: createMemoryFileSource('/legacy', files),
    id: 'fixture-kb',
    title: 'Fixture knowledge base',
    mintId: createSequentialMinter(),
  });
  if (!result.ok) throw new Error(`the fixture was refused: ${JSON.stringify(result.refusals)}`);
  return { files, conversion: result.conversion, converted: applyConversion(files, result.conversion) };
}

// endregion | Helpers
