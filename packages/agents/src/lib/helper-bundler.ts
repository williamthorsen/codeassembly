import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { findPackageRoot } from '@williamthorsen/toolbelt.packaging';
import type * as Esbuild from 'esbuild';

import { type AgentsGit, realGit } from './git.ts';
import type { HelperTarget } from './helper-manifest.ts';
import { isMissingFile, isRecord } from './type-guards.ts';

/** A bundle in the working tree that no longer matches the helpers that produce it. */
export interface BundleDrift {
  /** Path to the bundle, relative to the content root. */
  readonly out: string;
  readonly reason: DriftReason;
}

export type DriftReason = 'differs' | 'missing' | 'orphaned';

/** Imports the esbuild module; the default imports the installed peer. */
export type EsbuildImporter = () => Promise<typeof Esbuild>;

/** The bundles in a content root's working tree, which a fresh build is checked against. */
export interface ExistingBundles {
  /** Returns a bundle's bytes in the working tree, or `undefined` when the file is absent. */
  read: (out: string) => Buffer | undefined;
  /** Every `.mjs` under the content root that git tracks and the working tree contains, relative to the root. */
  tracked: readonly string[];
}

/**
 * Bundles each helper into a self-contained `.mjs` at `outRoot/<out>`, so that it runs under `node` without any of its
 * dependencies installed. The options are the tool's and not a repository's, so every content root bundles alike.
 * esbuild is imported only when there is a helper to build.
 */
export async function bundleHelpers(
  targets: ReadonlyArray<HelperTarget>,
  outRoot: string,
  importEsbuild: EsbuildImporter = importInstalledEsbuild,
): Promise<void> {
  if (targets.length === 0) {
    return;
  }

  const { build } = await loadEsbuild(importEsbuild);
  for (const target of targets) {
    await build({
      entryPoints: [target.entryPath],
      outfile: path.join(outRoot, target.out),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'es2022',
      banner: { js: REQUIRE_SHIM },
      minify: true,
      // Keeps a deployed helper's stack traces legible.
      keepNames: true,
      // Resolve a workspace dependency from its `source` `.ts` export condition so that the bundle does not require
      // that package to be pre-built.
      conditions: ['source'],
    });
  }
}

/**
 * Builds every helper into a temporary directory and reports each bundle in `contentRoot`'s working tree that has
 * drifted from that build.
 */
export async function checkHelperBundles(
  contentRoot: string,
  targets: ReadonlyArray<HelperTarget>,
  // eslint-disable-next-line unicorn/prefer-options-parameter -- injected dependencies, not an options object.
  importEsbuild: EsbuildImporter = importInstalledEsbuild,
  git: AgentsGit = realGit,
): Promise<BundleDrift[]> {
  const existing = readExistingBundles(contentRoot, git);
  const outRoot = await mkdtemp(path.join(tmpdir(), 'helper-bundles-'));
  try {
    await bundleHelpers(targets, outRoot, importEsbuild);
    const built = new Map<string, Buffer>();
    for (const target of targets) {
      built.set(target.out, await readFile(path.join(outRoot, target.out)));
    }
    return findDriftedBundles(built, existing);
  } finally {
    await rm(outRoot, { force: true, recursive: true });
  }
}

/** Compares freshly built bundles against the existing ones, returning every bundle that drifted. */
export function findDriftedBundles(built: ReadonlyMap<string, Buffer>, existing: ExistingBundles): BundleDrift[] {
  const drifted: BundleDrift[] = [];

  for (const [out, bytes] of built) {
    const existingBytes = existing.read(out);
    if (existingBytes === undefined) {
      drifted.push({ out, reason: 'missing' });
    } else if (!existingBytes.equals(bytes)) {
      drifted.push({ out, reason: 'differs' });
    }
  }

  for (const out of existing.tracked) {
    if (!built.has(out)) {
      drifted.push({ out, reason: 'orphaned' });
    }
  }

  return drifted;
}

/**
 * Reads the bundles in `contentRoot`'s working tree, taking the tracked ones from git's index. Throws when the root is
 * not inside a git work tree, since there is then no tracked set in which to find an orphaned bundle.
 */
export function readExistingBundles(contentRoot: string, git: AgentsGit = realGit): ExistingBundles {
  let trackedFiles: string[];
  try {
    trackedFiles = git.listTrackedFiles(contentRoot);
  } catch (error: unknown) {
    throw new Error(
      `The bundle check reads the tracked bundles from git, but ${contentRoot} is not inside a git work tree.`,
      { cause: error },
    );
  }

  function read(out: string): Buffer | undefined {
    return readWorkingTreeFile(path.join(contentRoot, out));
  }

  return {
    read,
    tracked: trackedFiles.filter((file) => file.endsWith('.mjs') && read(file) !== undefined),
  };
}

// A CommonJS dependency (`yaml`) imports Node built-ins via bare `require('process')` calls.
// esbuild's ESM output otherwise doesn't define `require`, so this banner restores a real one via `createRequire`.
const REQUIRE_SHIM =
  "import { createRequire as __cjsCreateRequire } from 'node:module';\nconst require = __cjsCreateRequire(import.meta.url);";

// region | Helpers

/** Renders the esbuild version range that this tool declares as its peer, or `undefined` when it cannot be read. */
async function describePeerRange(): Promise<string | undefined> {
  try {
    const parsed: unknown = JSON.parse(
      await readFile(path.join(findPackageRoot(import.meta.url), 'package.json'), 'utf8'),
    );
    const peers = isRecord(parsed) ? parsed['peerDependencies'] : undefined;
    const range = isRecord(peers) ? peers['esbuild'] : undefined;
    return typeof range === 'string' ? range : undefined;
  } catch {
    return;
  }
}

/** Imports the esbuild peer from wherever the running tool resolves its dependencies. */
async function importInstalledEsbuild(): Promise<typeof Esbuild> {
  return await import('esbuild');
}

/** Reports whether `error` is the failure to resolve esbuild itself, rather than a module that esbuild imports. */
function isMissingEsbuild(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    error.code === 'ERR_MODULE_NOT_FOUND' &&
    error.message.includes("'esbuild'")
  );
}

/** Imports esbuild, turning its absence into an error that names the package to add. */
async function loadEsbuild(importEsbuild: EsbuildImporter): Promise<typeof Esbuild> {
  try {
    return await importEsbuild();
  } catch (error: unknown) {
    if (!isMissingEsbuild(error)) {
      throw error;
    }
    const range = await describePeerRange();
    const spec = range === undefined ? 'esbuild' : `esbuild@${range}`;
    throw new Error(
      `Bundling helpers needs esbuild, which isn't installed. Add ${spec} as a devDependency of the package that builds the helpers.`,
      { cause: error },
    );
  }
}

/** Returns the bytes at `filePath`, or `undefined` when the file is absent. */
function readWorkingTreeFile(filePath: string): Buffer | undefined {
  try {
    return readFileSync(filePath);
  } catch (error: unknown) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }
}

// endregion | Helpers
