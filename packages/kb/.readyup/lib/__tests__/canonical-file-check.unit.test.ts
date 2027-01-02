import { assert, describe, expect, it } from 'vitest';

import { GITIGNORE_FILE } from '../../../src/layout/index.ts';
import { CANONICAL_FILES, type CanonicalFile } from '../../../src/scaffold/canonical-set.ts';
import { judgeCanonicalFile } from '../canonical-file-check.ts';

describe(judgeCanonicalFile, () => {
  it('reports an absent managed file', () => {
    expect(judgeCanonicalFile(findFile('managed'), undefined)).toEqual({ ok: false, detail: 'absent' });
  });

  it('reports an absent seeded file', () => {
    expect(judgeCanonicalFile(findFile('seeded'), undefined)).toEqual({ ok: false, detail: 'absent' });
  });

  it('accepts every managed file that matches its seed', () => {
    const managed = CANONICAL_FILES.filter((entry) => entry.ownership === 'managed');
    for (const file of managed) {
      expect(judgeCanonicalFile(file, file.render({ name: 'any-store' }))).toEqual({ ok: true });
    }
  });

  it('reports a managed file that differs from its seed', () => {
    const file = findFile('managed');

    expect(judgeCanonicalFile(file, `${file.render({ name: '' })}# edited\n`)).toEqual({
      ok: false,
      detail: 'differs from the kb seed',
    });
  });

  it('accepts a .gitignore that adds entries to its seed', () => {
    const file = CANONICAL_FILES.find((entry) => entry.path === GITIGNORE_FILE);
    assert.ok(file);

    expect(judgeCanonicalFile(file, `${file.render({ name: '' })}.idea/\n`)).toEqual({ ok: true });
  });

  it('accepts a seeded file whatever it contains', () => {
    expect(judgeCanonicalFile(findFile('seeded'), 'edited by the store\n')).toEqual({ ok: true });
  });
});

// region | Helpers

/** Returns the first canonical file of the given ownership. */
function findFile(ownership: CanonicalFile['ownership']): CanonicalFile {
  const file = CANONICAL_FILES.find((entry) => entry.ownership === ownership);
  if (file === undefined) throw new Error(`the canonical set has no ${ownership} file`);
  return file;
}

// endregion | Helpers
