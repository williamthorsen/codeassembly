import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  assertSupportedContentFormats,
  describeSupportedFormats,
  findContentFormatProblem,
  readContentRootManifest,
} from '../content-root-manifest.ts';

describe(readContentRootManifest, () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await makeBaseDir();
  });

  afterEach(async () => {
    await rm(baseDir, { recursive: true, force: true });
  });

  it('reads a root without a manifest as format 1', async () => {
    const root = await makeRoot(baseDir, 'bare');

    expect(await readContentRootManifest(root)).toEqual({ format: 1, support: [] });
  });

  it('reads the declared format', async () => {
    const root = await makeRoot(baseDir, 'declared', 'format: 1\n');

    expect(await readContentRootManifest(root)).toEqual({ format: 1, support: [] });
  });

  it('reads a format that this tool does not support, leaving the support decision to the caller', async () => {
    const root = await makeRoot(baseDir, 'ahead', 'format: 99\n');

    expect(await readContentRootManifest(root)).toEqual({ format: 99, support: [] });
  });

  it('accepts an unknown key alongside the format', async () => {
    const root = await makeRoot(baseDir, 'reserved', 'format: 1\nhelpers:\n  - src/kb-add/cli.ts\n');

    expect(await readContentRootManifest(root)).toEqual({ format: 1, support: [] });
  });

  it('reads the declared support files as normalized paths', async () => {
    const root = await makeRoot(
      baseDir,
      'support',
      'format: 4\nsupport:\n  - _data/work-types.json\n  - ./_data/briefs/\n',
    );

    expect(await readContentRootManifest(root)).toEqual({
      format: 4,
      support: ['_data/work-types.json', '_data/briefs/'],
    });
  });

  it.each([
    ['a scalar', 'support: _data/work-types.json\n'],
    ['a non-string entry', 'support:\n  - 3\n'],
    ['an empty entry', "support:\n  - ''\n"],
    ['the skills directory itself', 'support:\n  - .\n'],
    ['an absolute path', 'support:\n  - /etc/passwd\n'],
    ['a path that leaves skills/', 'support:\n  - _data/../../scripts/x.mjs\n'],
  ])('rejects a support list with %s', async (label, body) => {
    const root = await makeRoot(baseDir, `support-${label.replaceAll(' ', '-')}`, `format: 4\n${body}`);

    await expect(readContentRootManifest(root)).rejects.toThrow(/support/);
  });

  it('rejects a manifest whose YAML will not parse, naming the file', async () => {
    const root = await makeRoot(baseDir, 'unparseable', 'format: [1\n');

    await expect(readContentRootManifest(root)).rejects.toThrow(root);
  });

  it.each([
    ['no format key', 'helpers: []\n'],
    ['an empty document', '\n'],
    ['a string format', "format: '1'\n"],
    ['a zero format', 'format: 0\n'],
    ['a negative format', 'format: -1\n'],
    ['a fractional format', 'format: 1.5\n'],
  ])('rejects a manifest with %s', async (label, body) => {
    const root = await makeRoot(baseDir, `invalid-${label.replaceAll(' ', '-')}`, body);

    await expect(readContentRootManifest(root)).rejects.toThrow(/format/);
  });
});

describe(describeSupportedFormats, () => {
  // The sentence that this renders is the whole remedy given to a refused producer, so the noun agrees with the count
  // and the last element joins with "and" rather than a comma.
  it('names the supported formats as a reader says them', () => {
    expect(describeSupportedFormats()).toBe('content formats 1, 2, 3, and 4');
  });
});

describe(findContentFormatProblem, () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await makeBaseDir();
  });

  afterEach(async () => {
    await rm(baseDir, { recursive: true, force: true });
  });

  it('does not report a problem for a root without a manifest', async () => {
    const root = await makeRoot(baseDir, 'bare');

    expect(await findContentFormatProblem(root)).toBeUndefined();
  });

  it.each([1, 2, 3])('does not report a problem for supported format %i', async (format) => {
    const root = await makeRoot(baseDir, `supported-${format}`, `format: ${format}\n`);

    expect(await findContentFormatProblem(root)).toBeUndefined();
  });

  it('classifies a format outside the supported set as unsupported', async () => {
    const root = await makeRoot(baseDir, 'ahead', 'format: 5\n');

    expect(await findContentFormatProblem(root)).toEqual({ kind: 'unsupported', detail: expect.stringContaining('5') });
  });

  it('classifies an unreadable manifest as malformed, naming the file', async () => {
    const root = await makeRoot(baseDir, 'unparseable', 'format: [1\n');

    const problem = await findContentFormatProblem(root);

    expect(problem?.kind).toBe('malformed');
    expect(problem?.detail).toContain(root);
  });
});

describe(assertSupportedContentFormats, () => {
  let baseDir: string;

  beforeEach(async () => {
    baseDir = await makeBaseDir();
  });

  afterEach(async () => {
    await rm(baseDir, { recursive: true, force: true });
  });

  it('passes roots that declare a supported format or none at all', async () => {
    const declared = await makeRoot(baseDir, 'declared', 'format: 1\n');
    const optionalTokens = await makeRoot(baseDir, 'optional-tokens', 'format: 2\n');
    const bare = await makeRoot(baseDir, 'bare');

    await expect(
      assertSupportedContentFormats([
        { name: 'declared', dir: declared },
        { name: 'optional-tokens', dir: optionalTokens },
        { name: 'bare', dir: bare },
      ]),
    ).resolves.toBeUndefined();
  });

  it('names every unsupported root, its declared format, and the supported formats', async () => {
    const first = await makeRoot(baseDir, 'first', 'format: 5\n');
    const second = await makeRoot(baseDir, 'second', 'format: 6\n');

    const failure = assertSupportedContentFormats([
      { name: 'org-guidance', dir: first },
      { name: 'personal', dir: second },
    ]);

    await expect(failure).rejects.toThrow(/org-guidance.*5.*personal.*6/s);
    await expect(failure).rejects.toThrow(/supports content formats 1, 2, 3, and 4/);
  });

  it('attributes a root by its name and its directory', async () => {
    const root = await makeRoot(baseDir, 'library', 'format: 5\n');

    await expect(assertSupportedContentFormats([{ name: 'codeassembly', dir: root }])).rejects.toThrow(
      `"codeassembly" (${root})`,
    );
  });

  // A manifest that will not parse does not have a declared version to compare, so the check raises it on its own
  // rather than folding it into the version mismatch that a reader would then be told to fix by upgrading.
  it('raises a malformed manifest separately from an unsupported format', async () => {
    const malformed = await makeRoot(baseDir, 'malformed', 'format: [1\n');
    const unsupported = await makeRoot(baseDir, 'unsupported', 'format: 5\n');

    await expect(
      assertSupportedContentFormats([
        { name: 'a', dir: malformed },
        { name: 'b', dir: unsupported },
      ]),
    ).rejects.toThrow(/Unreadable content manifest/);
  });
});

// region | Helpers

/** Creates a uniquely named temp directory to store the fixture content roots. */
async function makeBaseDir(): Promise<string> {
  const dir = path.join(tmpdir(), `agents-test-content-format-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  await mkdir(dir, { recursive: true });
  return dir;
}

/** Creates a content root under `baseDir`, writing `manifest` as its `codeassembly-content.yaml` when given. */
async function makeRoot(baseDir: string, name: string, manifest?: string): Promise<string> {
  const dir = path.join(baseDir, name);
  await mkdir(dir, { recursive: true });
  if (manifest !== undefined) {
    await writeFile(path.join(dir, 'codeassembly-content.yaml'), manifest, 'utf8');
  }
  return dir;
}

// endregion | Helpers
