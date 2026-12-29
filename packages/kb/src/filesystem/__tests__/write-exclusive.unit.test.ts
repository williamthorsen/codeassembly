import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { writeExclusive } from '../write-exclusive.ts';

describe(writeExclusive, () => {
  it('writes the content to an absent path and leaves no temp file', async () => {
    const directory = await makeTempDir('kb-write-exclusive-');
    const path = join(directory, 'target.md');

    expect(await writeExclusive(path, 'the content\n')).toBe(true);

    expect(await readFile(path, 'utf8')).toBe('the content\n');
    expect(await readdir(directory)).toStrictEqual(['target.md']);
  });

  it('returns false and leaves an existing file as it was', async () => {
    const directory = await makeTempDir('kb-write-exclusive-');
    const path = join(directory, 'target.md');
    await writeFile(path, 'original\n', 'utf8');

    expect(await writeExclusive(path, 'replacement\n')).toBe(false);

    expect(await readFile(path, 'utf8')).toBe('original\n');
    expect(await readdir(directory)).toStrictEqual(['target.md']);
  });
});
