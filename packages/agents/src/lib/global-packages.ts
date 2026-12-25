import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { z } from 'zod';

/** The result of asking a package manager's global installation for one package. */
export type GlobalPackageResult = { readonly dir: string } | { readonly searched: string };

/**
 * Looks up a package in the developer's global installation. `searched` describes the location that was searched,
 * and why it could not be searched when that is the case.
 */
export type GlobalPackageLookup = (name: string) => Promise<GlobalPackageResult>;

/** The packages that pnpm reports as installed globally, by name, or the reason that pnpm could not report them. */
export type PnpmGlobalListing = { readonly paths: ReadonlyMap<string, string> } | { readonly failure: string };

/**
 * Creates a lookup that asks pnpm for its global packages through `pnpm list --global --json`. pnpm runs at most once
 * per lookup, on its first call, and only when a caller needs a package that the `node_modules` chain lacks. A pnpm
 * failure of any kind yields `searched` with the reason rather than throwing, so a run that never needs the global
 * installation does not depend on pnpm.
 */
export function createPnpmGlobalPackageLookup(env: NodeJS.ProcessEnv = process.env): GlobalPackageLookup {
  let listing: Promise<PnpmGlobalListing> | undefined;
  return async (name) => {
    listing ??= listPnpmGlobalPackages(env);
    const result = await listing;
    if ('failure' in result) {
      return { searched: `${PNPM_GLOBAL_LOCATION} (not searched: ${result.failure})` };
    }
    const dir = result.paths.get(name);
    return dir === undefined ? { searched: PNPM_GLOBAL_LOCATION } : { dir };
  };
}

/** Parses the output of `pnpm list --global --json --depth 0` into the install directory of each listed package. */
export function parsePnpmGlobalListing(stdout: string): PnpmGlobalListing {
  let raw: unknown;
  try {
    raw = JSON.parse(stdout);
  } catch {
    return { failure: 'pnpm printed output that is not JSON' };
  }
  const result = PnpmListOutputSchema.safeParse(raw);
  if (!result.success) {
    return { failure: 'pnpm printed JSON of an unexpected shape' };
  }
  const dependencies = result.data[0]?.dependencies ?? {};
  return { paths: new Map(Object.entries(dependencies).map(([name, entry]) => [name, entry.path])) };
}

// region | Helpers

const execFileAsync = promisify(execFile);

/** How the error that names every searched location refers to pnpm's global installation. */
const PNPM_GLOBAL_LOCATION = "pnpm's global packages";

/** How long `pnpm list --global` may take; it reads every global install directory, so it gets twice git's budget. */
const PNPM_LIST_TIMEOUT_MS = 10_000;

/** The part of `pnpm list --json` that the lookup reads; every other field passes through. */
const PnpmListOutputSchema = z.array(
  z
    .object({
      dependencies: z.record(z.string(), z.object({ path: z.string().min(1) }).loose()).optional(),
    })
    .loose(),
);

/** Runs `pnpm list --global --json --depth 0`, reporting a failure to run it as the reason rather than throwing. */
async function listPnpmGlobalPackages(env: NodeJS.ProcessEnv): Promise<PnpmGlobalListing> {
  try {
    const { stdout } = await execFileAsync('pnpm', ['list', '--global', '--json', '--depth', '0'], {
      env,
      timeout: PNPM_LIST_TIMEOUT_MS,
    });
    return parsePnpmGlobalListing(stdout);
  } catch (error: unknown) {
    return { failure: describePnpmFailure(error) };
  }
}

/** Describes why `pnpm list` did not produce a listing. */
function describePnpmFailure(error: unknown): string {
  if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
    return 'pnpm is not on PATH';
  }
  if (error instanceof Error && 'killed' in error && error.killed === true) {
    return `pnpm did not answer within ${PNPM_LIST_TIMEOUT_MS / 1000} seconds`;
  }
  if (error instanceof Error && 'code' in error && typeof error.code === 'number') {
    return `pnpm exited with status ${error.code}`;
  }
  return describeError(error);
}

// endregion | Helpers
