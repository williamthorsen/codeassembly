import { realpath, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

import { readGitIndex } from '@williamthorsen/memex';

import { pathExists } from '../filesystem/exists.ts';
import type { KbGit, KbGitWriter } from '../git/git.ts';
import { STORE_MANIFEST_FILE } from '../layout/store-layout.ts';
import type { KbRegistry, KbRegistryEntry } from '../types.ts';
import { convertStore } from './convert-store.ts';
import type { ConversionRefusal, IdMinter, StoreConversion } from './types.ts';

/** The conversion that a run would apply to one store, the refusals that block it, or the store's absence. */
export type ConversionPlan = {
  /** The store's registry name, or `null` for a store without a registry entry. */
  name: string | null;
  path: string;
} & (
  | { status: 'planned'; conversion: StoreConversion }
  | { status: 'refused'; refusals: ConversionRefusal[] }
  | { status: 'absent' }
);

/** The git adapters that planning reads through. */
export interface PlanGit {
  git: KbGit;
  writer: KbGitWriter;
}

/** The path of a refusal that concerns the store as a whole rather than one of its files. */
export const STORE_PATH = '.';

/**
 * Plans the conversion of the legacy store at `storePath` without writing to the store. It refuses a store that has
 * `store.yaml`, one without a registry entry whose path is the store, an entry without a `description` or marked
 * `readonly`, a store outside a git working tree, and one with uncommitted or untracked changes. It also fetches the
 * branch's upstream, and refuses a branch without one that can be fetched, an upstream that already has `store.yaml`,
 * and a `HEAD` that differs from the upstream, because another clone may have converted the store. A `releaseRefusal`,
 * which the caller computes once for a run, is added to those refusals. Only when none of
 * those applies does it compute the conversion, reading the store from the git index, with the entry's name as the
 * store's `id` and its description as the `title`, and add the refusals that the conversion reports.
 */
export async function planConversion(input: {
  storePath: string;
  registry: KbRegistry;
  mintId?: IdMinter;
  git: PlanGit;
  releaseRefusal?: ConversionRefusal;
}): Promise<ConversionPlan> {
  const { storePath } = input;
  const entry = input.registry.entries.find((candidate) => candidate.path === storePath);
  const identity = { name: entry?.name ?? null, path: storePath };

  if (await pathExists(join(storePath, STORE_MANIFEST_FILE))) {
    return refuse(identity, [{ path: STORE_MANIFEST_FILE, reason: 'the store is already in the memex layout' }]);
  }

  const refusals = [
    ...(input.releaseRefusal === undefined ? [] : [input.releaseRefusal]),
    ...findEntryRefusals(entry),
    ...(await findWorkingTreeRefusals(storePath, input.git)),
  ];
  if (entry?.description === undefined || refusals.length > 0) return refuse(identity, refusals);

  const result = await convertStore({
    files: readGitIndex(storePath),
    id: entry.name,
    title: entry.description,
    ...(input.mintId !== undefined && { mintId: input.mintId }),
  });
  return result.ok
    ? { ...identity, status: 'planned', conversion: result.conversion }
    : refuse(identity, result.refusals);
}

/**
 * Plans the conversion of every store in the registry, in the registry's order, reporting a store whose path is not a
 * directory on this machine as absent.
 */
export async function planRegistryConversions(input: {
  registry: KbRegistry;
  mintId?: IdMinter;
  git: PlanGit;
  releaseRefusal?: ConversionRefusal;
}): Promise<ConversionPlan[]> {
  const plans: ConversionPlan[] = [];
  for (const entry of input.registry.entries) {
    plans.push(
      (await isDirectory(entry.path))
        ? await planConversion({ ...input, storePath: entry.path })
        : { name: entry.name, path: entry.path, status: 'absent' },
    );
  }
  return plans;
}

// region | Helpers

/** Returns the refusals that a store's registry entry, or its absence, produces. */
function findEntryRefusals(entry: KbRegistryEntry | undefined): ConversionRefusal[] {
  if (entry === undefined) {
    return [{ path: STORE_PATH, reason: 'no kb.yaml registry entry has the store as its path' }];
  }
  const refusals: ConversionRefusal[] = [];
  if (entry.description === undefined || entry.description === '') {
    refusals.push({
      path: STORE_PATH,
      reason: `the registry entry "${entry.name}" has no description, which the conversion writes as the store's title`,
    });
  }
  if (entry.readonly === true) {
    refusals.push({ path: STORE_PATH, reason: `the registry entry "${entry.name}" is marked readonly` });
  }
  return refusals;
}

/**
 * Fetches the branch's upstream and returns the refusal that it produces, if any: when the upstream cannot be found or
 * read, when it already has `store.yaml`, or when `HEAD` differs from it.
 */
function findUpstreamRefusal(storePath: string, git: PlanGit): ConversionRefusal | undefined {
  const unknown = 'so kb convert cannot tell whether another clone converted the store';
  const upstream = git.git.findUpstream({ cwd: storePath });
  if (!upstream.ok) return { path: STORE_PATH, reason: `the branch has no upstream, ${unknown}: ${upstream.message}` };

  const { remote, ref } = upstream.value;
  const fetched = git.writer.fetchRemote({ cwd: storePath, remote });
  if (!fetched.ok) return { path: STORE_PATH, reason: `git could not fetch ${remote}, ${unknown}: ${fetched.message}` };

  const converted = git.git.hasPathAtRef({ cwd: storePath, ref, path: STORE_MANIFEST_FILE });
  if (!converted.ok) return { path: STORE_PATH, reason: `git could not read ${ref}, ${unknown}: ${converted.message}` };
  if (converted.value) {
    return {
      path: STORE_PATH,
      reason: `${ref} already has ${STORE_MANIFEST_FILE}, so another clone converted the store; pull it instead`,
    };
  }

  const divergence = git.git.countDivergence({ cwd: storePath, ref });
  if (!divergence.ok) {
    return { path: STORE_PATH, reason: `git could not read ${ref}, ${unknown}: ${divergence.message}` };
  }
  const { ahead, behind } = divergence.value;
  if (ahead === 0 && behind === 0) return undefined;
  return {
    path: STORE_PATH,
    reason: `HEAD differs from ${ref}, with ${behind} behind and ${ahead} ahead; pull or push until the two match`,
  };
}

/**
 * Returns the refusals that the store's working tree produces: one when the store is outside a git working tree, and
 * otherwise one for each uncommitted or untracked path, relative to the store, followed by the upstream's refusal.
 */
async function findWorkingTreeRefusals(storePath: string, git: PlanGit): Promise<ConversionRefusal[]> {
  const topLevel = git.git.findTopLevel({ cwd: storePath });
  if (!topLevel.ok) return [{ path: STORE_PATH, reason: 'the store is not in a git working tree' }];

  const uncommitted = git.writer.listUncommittedPaths({ cwd: storePath });
  if (!uncommitted.ok) {
    return [{ path: STORE_PATH, reason: `git could not list the store's changes: ${uncommitted.message}` }];
  }
  const storeDir = relative(topLevel.value, await realpath(storePath));
  const pathRefusals = uncommitted.value.map((path) => ({
    path: relative(storeDir, path),
    reason: 'the file has uncommitted changes or is untracked',
  }));
  const upstreamRefusal = findUpstreamRefusal(storePath, git);
  return upstreamRefusal === undefined ? pathRefusals : [...pathRefusals, upstreamRefusal];
}

/** Reports whether `path` is a directory on this machine. */
async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

/** Builds a refused plan. */
function refuse(identity: { name: string | null; path: string }, refusals: ConversionRefusal[]): ConversionPlan {
  return { ...identity, status: 'refused', refusals };
}

// endregion | Helpers
