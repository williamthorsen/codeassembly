import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { bundleHelpers, type ExistingBundles, findDriftedBundles, readExistingBundles } from '../helper-bundler.ts';
import type { HelperTarget } from '../helper-manifest.ts';
import { makeFakeGit } from '../test-utils/make-fake-git.ts';

const TARGET: HelperTarget = { entry: '../src/demo/cli.ts', entryPath: '/repo/src/demo/cli.ts', out: 'demo.mjs' };

describe(bundleHelpers, () => {
  it('does not import esbuild when there is no helper to build', async () => {
    const importEsbuild = vi.fn(() => Promise.reject(new Error('should not be imported')));

    await bundleHelpers([], '/out', importEsbuild);

    expect(importEsbuild).not.toHaveBeenCalled();
  });

  it('names the package to add when esbuild is not installed', async () => {
    const importEsbuild = () => Promise.reject(makeModuleNotFound('esbuild'));

    await expect(bundleHelpers([TARGET], '/out', importEsbuild)).rejects.toThrow(
      /^Bundling helpers needs esbuild, which isn't installed\. Add esbuild@\S+ as a devDependency/,
    );
  });

  it('rethrows the failure to resolve a module other than esbuild itself', async () => {
    const importEsbuild = () => Promise.reject(makeModuleNotFound('@esbuild/darwin-arm64'));

    await expect(bundleHelpers([TARGET], '/out', importEsbuild)).rejects.toThrow(/@esbuild\/darwin-arm64/);
  });
});

describe(findDriftedBundles, () => {
  it('reports nothing when every built bundle matches the existing one', () => {
    const drifted = findDriftedBundles(
      makeBuiltBundles({ 'skills/one/one.mjs': 'alpha', 'scripts/two.mjs': 'beta' }),
      makeExistingBundles({ 'skills/one/one.mjs': 'alpha', 'scripts/two.mjs': 'beta' }),
    );

    expect(drifted).toEqual([]);
  });

  it('reports a bundle whose existing bytes differ from the fresh build', () => {
    const drifted = findDriftedBundles(
      makeBuiltBundles({ 'skills/one/one.mjs': 'rebuilt' }),
      makeExistingBundles({ 'skills/one/one.mjs': 'stale' }),
    );

    expect(drifted).toEqual([{ out: 'skills/one/one.mjs', reason: 'differs' }]);
  });

  it('reports a built bundle that the working tree lacks as missing', () => {
    const drifted = findDriftedBundles(makeBuiltBundles({ 'skills/new/new.mjs': 'alpha' }), makeExistingBundles({}));

    expect(drifted).toEqual([{ out: 'skills/new/new.mjs', reason: 'missing' }]);
  });

  it('reports a tracked bundle that no helper produces', () => {
    const drifted = findDriftedBundles(
      makeBuiltBundles({ 'skills/one/one.mjs': 'alpha' }),
      makeExistingBundles({ 'skills/one/one.mjs': 'alpha', 'skills/gone/gone.mjs': 'orphan' }),
    );

    expect(drifted).toEqual([{ out: 'skills/gone/gone.mjs', reason: 'orphaned' }]);
  });
});

describe(readExistingBundles, () => {
  it('reads the bytes that the working tree contains for a bundle', () => {
    const contentRoot = makeContentRoot({ 'skills/demo/demo.mjs': 'rebuilt' });
    const git = makeFakeGit({ trackedFiles: ['skills/demo/demo.mjs'] });

    expect(readExistingBundles(contentRoot, git).read('skills/demo/demo.mjs')?.toString('utf8')).toBe('rebuilt');
  });

  it('reads nothing for a bundle that the working tree lacks', () => {
    const contentRoot = makeContentRoot({});

    expect(
      readExistingBundles(contentRoot, makeFakeGit({ trackedFiles: [] })).read('skills/new/new.mjs'),
    ).toBeUndefined();
  });

  it('tracks only the tracked .mjs files that the working tree still contains', () => {
    const contentRoot = makeContentRoot({
      'scripts/relay.mjs': 'relay',
      'scripts/untracked.mjs': 'untracked',
      'skills/demo/SKILL.md': '# demo\n',
    });
    const git = makeFakeGit({ trackedFiles: ['scripts/deleted.mjs', 'scripts/relay.mjs', 'skills/demo/SKILL.md'] });

    expect(readExistingBundles(contentRoot, git).tracked).toEqual(['scripts/relay.mjs']);
  });

  it('fails naming the content root when it is not inside a git work tree', () => {
    expect(() => readExistingBundles('/content', makeFakeGit())).toThrow('/content is not inside a git work tree');
  });
});

// region | Helpers

/** Builds the freshly-built bundle map from output paths to their contents. */
function makeBuiltBundles(contents: Record<string, string>): Map<string, Buffer> {
  return new Map(Object.entries(contents).map(([out, text]) => [out, Buffer.from(text, 'utf8')]));
}

/** Writes `files` into a throwaway content root and returns its path. */
function makeContentRoot(files: Record<string, string>): string {
  const contentRoot = mkdtempSync(join(tmpdir(), 'helper-bundler-'));
  onTestFinished(() => rmSync(contentRoot, { force: true, recursive: true }));
  for (const [relativePath, contents] of Object.entries(files)) {
    const filePath = join(contentRoot, relativePath);
    mkdirSync(dirname(filePath), { recursive: true });
    writeFileSync(filePath, contents, 'utf8');
  }
  return contentRoot;
}

/** Stands in for the working tree, serving `contents` as both the existing bytes and the tracked set. */
function makeExistingBundles(contents: Record<string, string>): ExistingBundles {
  return {
    read: (out) => {
      const text = contents[out];
      return text === undefined ? undefined : Buffer.from(text, 'utf8');
    },
    tracked: Object.keys(contents),
  };
}

/** Builds the error that Node raises when an import specifier does not resolve to any installed package. */
function makeModuleNotFound(specifier: string): Error {
  return Object.assign(new Error(`Cannot find package '${specifier}' imported from /repo/dist/esm/lib/x.js`), {
    code: 'ERR_MODULE_NOT_FOUND',
  });
}

// endregion | Helpers
