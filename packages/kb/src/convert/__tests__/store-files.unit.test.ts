import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { KB_MEMEX_RECORD_TYPES } from '../../layout/memex-declaration.ts';
import { selectCanonicalFiles } from '../../scaffold/canonical-set.ts';
import { renderGitignoreSeed, renderSourcesGitattributesSeed } from '../../scaffold/render-seeds.ts';
import { WRITER_LEVEL } from '../../store/writer-level.ts';
import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { assignPaths } from '../assign-paths.ts';
import { inventoryStore } from '../inventory.ts';
import { buildSidecars, buildStoreFiles } from '../store-files.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';

const CONFIG = [
  '# Check configuration for this knowledge store.',
  '#',
  'scope: Records for the store-file tests.',
  'kind: domain',
  '# A comment on visibility.',
  'visibility: shared',
  '',
  '# targets:',
  '#   - content/**/*.md',
  '',
].join('\n');

describe(buildStoreFiles, () => {
  it('writes store.yaml with the store identity, scope, visibility, sidecars, and record types', async () => {
    const { writes } = await buildMemoryStoreFiles({ 'content/_triage/Idea.md': 'An idea.\n' });

    expect(parse(writes.get('store.yaml') ?? '')).toStrictEqual({
      'spec-version': 1,
      id: 'fixture-kb',
      title: 'Fixture knowledge base',
      scope: 'Records for the store-file tests.',
      visibility: 'shared',
      sidecars: ['sources/.gitattributes', '_triage/**'],
      'record-types': KB_MEMEX_RECORD_TYPES,
    });
    expect(writes.get('store.yaml')).not.toMatch(/^\s*slug:/m);
  });

  it('removes scope and visibility from .kb/config.yaml, keeps its comments, and declares the writer level', async () => {
    const { writes } = await buildMemoryStoreFiles({});

    expect(writes.get('.kb/config.yaml')).toBe(
      [
        '# Check configuration for this knowledge store.',
        '#',
        'kind: domain',
        `min-writer-level: ${WRITER_LEVEL}`,
        '',
        '# A comment on visibility.',
        '# targets:',
        '#   - content/**/*.md',
        '',
      ].join('\n'),
    );
  });

  it('replaces a min-writer-level that .kb/config.yaml already declares', async () => {
    const { writes } = await buildMemoryStoreFiles({ '.kb/config.yaml': 'kind: domain\nmin-writer-level: 99\n' });

    expect(writes.get('.kb/config.yaml')).toBe(`kind: domain\nmin-writer-level: ${WRITER_LEVEL}\n`);
  });

  it('writes .kb/config.yaml with the writer level alone when the file declares nothing else', async () => {
    const { writes } = await buildMemoryStoreFiles({ '.kb/config.yaml': 'scope: Notes.\n' });

    expect(writes.get('.kb/config.yaml')).toBe(`min-writer-level: ${WRITER_LEVEL}\n`);
  });

  it('writes each managed canonical file that differs, and each seeded one that is absent', async () => {
    const managed = selectCanonicalFiles('memex').filter(
      (file) => file.ownership === 'managed' && file.path !== 'records/sources/.gitattributes',
    );
    const { writes } = await buildMemoryStoreFiles({
      '.editorconfig': 'stale\n',
      'README.md': '# My store\n',
      'content/sources/.gitattributes': renderSourcesGitattributesSeed(),
    });

    expect(writes.get('.editorconfig')).not.toBe('stale\n');
    expect(writes.has('README.md')).toBe(false);
    expect(writes.has('.agents/preferences.yaml')).toBe(true);
    expect(writes.has('records/sources/.gitattributes')).toBe(false);
    for (const file of managed) {
      expect(writes.has(file.path), file.path).toBe(true);
    }
  });

  it('keeps an existing .gitignore and writes the seed when the store has none', async () => {
    const withIgnore = await buildMemoryStoreFiles({ '.gitignore': '.idea/\n' });
    const withoutIgnore = await buildMemoryStoreFiles({});

    expect(withIgnore.writes.has('.gitignore')).toBe(false);
    expect(withoutIgnore.writes.get('.gitignore')).toBe(renderGitignoreSeed());
  });

  it('deletes .kb/schema.yaml when the store has one', async () => {
    const withSchema = await buildMemoryStoreFiles({ '.kb/schema.yaml': 'fields: {}\n' });
    const withoutSchema = await buildMemoryStoreFiles({});

    expect(withSchema.deletions).toStrictEqual(['.kb/schema.yaml']);
    expect(withoutSchema.deletions).toStrictEqual([]);
  });
});

describe(buildSidecars, () => {
  it('covers each outermost folder without a record by one pattern and every other file by its path', async () => {
    const { assignment } = await assignMemoryStore({
      'content/LICENSE': 'text',
      'content/assertions/A.md': ASSERTION,
      'content/assertions/notes.txt': 'notes',
      'content/assertions/attachments/b.png': 'binary',
      'content/assertions/attachments/c.png': 'binary',
      'content/_triage/Idea.md': 'An idea.\n',
      'content/_triage/img/a.png': 'binary',
      'content/sources/.gitattributes': '* -text\n',
    });

    expect(buildSidecars(assignment)).toStrictEqual([
      'sources/.gitattributes',
      'LICENSE',
      '_triage/**',
      'assertions/attachments/**',
      'assertions/notes.txt',
    ]);
  });
});

// region | Helpers

const ASSERTION = [
  '---',
  'recordType: assertion',
  'title: A',
  'created: 2026-01-01',
  'updated: 2026-01-01',
  'tags: []',
  '---',
  '',
].join('\n');

/** Inventories a store held in memory, with {@link CONFIG}, and assigns its paths. */
async function assignMemoryStore(files: Record<string, string>) {
  const source = createMemoryFileSource('/store', { '.kb/config.yaml': CONFIG, ...files });
  const { inventory } = await inventoryStore(source);
  return { source, inventory, ...assignPaths(inventory, createSequentialMinter()) };
}

/** Computes the store files of a store held in memory. */
async function buildMemoryStoreFiles(files: Record<string, string>): ReturnType<typeof buildStoreFiles> {
  const { source, inventory, assignment } = await assignMemoryStore(files);
  return buildStoreFiles({ files: source, inventory, assignment, id: 'fixture-kb', title: 'Fixture knowledge base' });
}

// endregion | Helpers
