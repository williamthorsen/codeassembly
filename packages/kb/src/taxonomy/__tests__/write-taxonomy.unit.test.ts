import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { KbLoaderError } from '../../config/kb-loader-error.ts';
import { pathExists } from '../../filesystem/exists.ts';
import { TAXONOMY_FILE } from '../../layout/index.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import { kbRootAt, makeKbRoot } from '../../test-utils/kb-root.ts';
import { makeMemexStore } from '../../test-utils/make-store.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import type { KbRoot } from '../../types.ts';
import { loadTaxonomy } from '../load-taxonomy.ts';
import { writeTaxonomy } from '../write-taxonomy.ts';

const SEEDED = `# Taxonomy for this store.
domains:
  # the engineering spine
  engineering: Software engineering practice
  engineering/tooling: Build, test, and development tooling
`;

describe(writeTaxonomy, () => {
  it('writes the taxonomy of a store in the memex layout into its .kb/ directory', async () => {
    const kbRoot = kbRootAt(await makeMemexStore());

    const { added } = await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] });

    expect(added).toStrictEqual(['engineering']);
    expect(await readFile(join(kbRoot.path, TAXONOMY_FILE), 'utf8')).toBe('domains:\n  engineering:\n');
  });

  it('creates the file and the requested block when none exists', async () => {
    const kbRoot = await makeKbRoot();

    const { added } = await writeTaxonomy({
      kbRoot,
      declarations: [{ path: 'engineering', description: 'Practice', provisional: false }],
    });

    expect(added).toEqual(['engineering']);
    expect(await readTaxonomy(kbRoot)).toBe('domains:\n  engineering: Practice\n');
  });

  it('preserves comments and existing key order when appending', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: SEEDED });

    await writeTaxonomy({
      kbRoot,
      declarations: [{ path: 'languages', description: 'Programming languages', provisional: false }],
    });

    expect(await readTaxonomy(kbRoot)).toBe(`${SEEDED}  languages: Programming languages\n`);
  });

  it('creates a missing block beside an existing one', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: SEEDED });

    await writeTaxonomy({ kbRoot, declarations: [{ path: 'tools/vim', provisional: true }] });

    expect(await readTaxonomy(kbRoot)).toBe(`${SEEDED}provisional:\n  tools/vim:\n`);
  });

  it('appends a batch in path order rather than call order', async () => {
    const kbRoot = await makeKbRoot();

    const { added } = await writeTaxonomy({
      kbRoot,
      declarations: [
        { path: 'tools', provisional: true },
        { path: 'engineering', provisional: true },
        { path: 'languages', provisional: true },
      ],
    });

    expect(added).toEqual(['engineering', 'languages', 'tools']);
    expect(await readTaxonomy(kbRoot)).toBe('provisional:\n  engineering:\n  languages:\n  tools:\n');
  });

  it('writes each declaration to the block that its provisional flag names', async () => {
    const kbRoot = await makeKbRoot();

    await writeTaxonomy({
      kbRoot,
      declarations: [
        { path: 'engineering', description: 'Practice', provisional: false },
        { path: 'scratch', provisional: true },
      ],
    });

    expect(await readTaxonomy(kbRoot)).toBe('domains:\n  engineering: Practice\nprovisional:\n  scratch:\n');
  });

  it('writes a description-less domain as a bare key', async () => {
    const kbRoot = await makeKbRoot();

    await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', description: '', provisional: true }] });

    expect(await readTaxonomy(kbRoot)).toBe('provisional:\n  engineering:\n');
  });

  it('leaves the file untouched when every path is already declared', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: SEEDED });

    const { added } = await writeTaxonomy({
      kbRoot,
      declarations: [{ path: 'engineering', description: 'A different description', provisional: false }],
    });

    expect(added).toEqual([]);
    expect(await readTaxonomy(kbRoot)).toBe(SEEDED);
  });

  it('skips a path declared by the other block rather than duplicating it across blocks', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: SEEDED });

    const { added } = await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: true }] });

    expect(added).toEqual([]);
    expect(await readTaxonomy(kbRoot)).toBe(SEEDED);
  });

  it('adds only the absent paths of a partially-declared batch', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: SEEDED });

    const { added } = await writeTaxonomy({
      kbRoot,
      declarations: [
        { path: 'engineering', provisional: false },
        { path: 'languages', provisional: false },
      ],
    });

    expect(added).toEqual(['languages']);
  });

  it('appends to a comment-only stub without disturbing its comments', async () => {
    const stub = '# Taxonomy for this store.\n#\n# Keys are relative to content/assertions/.\n';
    const kbRoot = await makeKbRoot({ taxonomy: stub });

    await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: true }] });

    expect(await readTaxonomy(kbRoot)).toBe(`${stub}\nprovisional:\n  engineering:\n`);
  });

  it('fills a block header that has nothing under it, in place', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: 'domains:\nprovisional:\n  tools: Tooling\n' });

    const { added } = await writeTaxonomy({
      kbRoot,
      declarations: [{ path: 'engineering', description: 'Practice', provisional: false }],
    });

    expect(added).toEqual(['engineering']);
    expect(await readTaxonomy(kbRoot)).toBe('domains:\n  engineering: Practice\nprovisional:\n  tools: Tooling\n');
  });

  it('writes a description-less domain into an empty block as a bare key', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: 'domains:\nprovisional:\n' });

    await writeTaxonomy({
      kbRoot,
      declarations: [
        { path: 'engineering', provisional: true },
        { path: 'tools', provisional: true },
      ],
    });

    expect(await readTaxonomy(kbRoot)).toBe('domains:\nprovisional:\n  engineering:\n  tools:\n');
  });

  it('keeps a comment on an empty block header on that header line', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: 'domains: # nothing yet\nprovisional:\n  t: T\n' });

    await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] });

    expect(await readTaxonomy(kbRoot)).toBe('domains: # nothing yet\n  engineering:\nprovisional:\n  t: T\n');
  });

  it('keeps a comment written above an empty block', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: '# header\ndomains:\nprovisional:\n  t: T\n' });

    await writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] });

    expect(await readTaxonomy(kbRoot)).toBe('# header\ndomains:\n  engineering:\nprovisional:\n  t: T\n');
  });

  it('refuses a malformed file, attaching the parse failure as the cause', async () => {
    const seeded = 'domains: [unterminated\n';
    const kbRoot = await makeKbRoot({ taxonomy: seeded });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] }),
    ).rejects.toHaveProperty('cause', expect.any(Error));
    expect(await readTaxonomy(kbRoot)).toBe(seeded);
  });

  it('refuses a block containing a scalar, leaving the file untouched', async () => {
    const seeded = 'domains: not-a-mapping\nprovisional:\n  t: T\n';
    const kbRoot = await makeKbRoot({ taxonomy: seeded });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', description: 'Practice', provisional: false }] }),
    ).rejects.toBeInstanceOf(KbLoaderError);
    expect(await readTaxonomy(kbRoot)).toBe(seeded);
  });

  it('refuses a block containing a sequence, leaving the file untouched', async () => {
    const seeded = 'domains:\n  - engineering\n  - tools\n';
    const kbRoot = await makeKbRoot({ taxonomy: seeded });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'languages', description: 'Langs', provisional: false }] }),
    ).rejects.toThrow(/"domains" must be a mapping/);
    expect(await readTaxonomy(kbRoot)).toBe(seeded);
  });

  it('refuses a malformed block even when writing to the other one', async () => {
    const seeded = 'domains: not-a-mapping\n';
    const kbRoot = await makeKbRoot({ taxonomy: seeded });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'tools', provisional: true }] }),
    ).rejects.toBeInstanceOf(KbLoaderError);
    expect(await readTaxonomy(kbRoot)).toBe(seeded);
  });

  it('writes what loadTaxonomy reads back', async () => {
    const kbRoot = await makeKbRoot();

    await writeTaxonomy({
      kbRoot,
      declarations: [
        { path: 'engineering', description: 'Practice', provisional: false },
        { path: 'engineering/tooling', provisional: true },
      ],
    });

    expect(await loadTaxonomy({ kbRoot })).toEqual(
      new Map([
        ['engineering', { description: 'Practice', provisional: false }],
        ['engineering/tooling', { description: '', provisional: true }],
      ]),
    );
  });

  it('throws on a malformed key without writing any of the batch', async () => {
    const kbRoot = await makeKbRoot();

    await expect(
      writeTaxonomy({
        kbRoot,
        declarations: [
          { path: 'engineering', provisional: false },
          { path: 'content/assertions/tools', provisional: false },
        ],
      }),
    ).rejects.toBeInstanceOf(KbLoaderError);
    await expect(readTaxonomy(kbRoot)).rejects.toThrow(/ENOENT/);
  });

  it('refuses a file whose YAML cannot be parsed', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: 'domains: [unterminated\n' });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] }),
    ).rejects.toBeInstanceOf(KbLoaderError);
  });

  it('refuses a file whose top level is not a mapping', async () => {
    const kbRoot = await makeKbRoot({ taxonomy: '- engineering\n' });

    await expect(
      writeTaxonomy({ kbRoot, declarations: [{ path: 'engineering', provisional: false }] }),
    ).rejects.toThrow(/mapping/);
  });
});

describe('writeTaxonomy, in a store that requires a higher writer level', () => {
  it('throws a KbWriteGuardError and writes nothing', async () => {
    const kbRoot = kbRootAt(await makeMemexStore());
    await requireHigherWriterLevel(kbRoot.path);

    await expect(
      writeTaxonomy({
        kbRoot,
        declarations: [{ path: 'engineering', provisional: false }],
      }),
    ).rejects.toSatisfy(isKbWriteGuardError);
    expect(await pathExists(join(kbRoot.path, TAXONOMY_FILE))).toBe(false);
  });
});

// region | Helpers

/** Reads the store's taxonomy file as raw text, so that a test can assert on formatting rather than parsed content. */
function readTaxonomy(kbRoot: KbRoot): Promise<string> {
  return readFile(join(kbRoot.path, TAXONOMY_FILE), 'utf8');
}

// endregion | Helpers
