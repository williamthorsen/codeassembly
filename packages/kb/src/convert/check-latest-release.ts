import { describeError } from '@williamthorsen/toolbelt.errors';

import { isRecord } from '../type-guards.ts';
import { STORE_PATH } from './plan-conversion.ts';
import type { ConversionRefusal } from './types.ts';

/** The outcome of looking up the newest published release: its version, or why the lookup failed. */
export type ReleaseLookup = { ok: true; version: string } | { ok: false; message: string };

/** The npm registry's record of the newest published release of `@williamthorsen/kb`. */
export const LATEST_RELEASE_URL = 'https://registry.npmjs.org/@williamthorsen/kb/latest';

/**
 * Returns the refusal that converting with the running kb produces, if any: when the newest release could not be
 * looked up, or when the running version is older than it or is not a release version (`x.y.z`), because a conversion
 * runs on the newest release's safeguards. A running version newer than the newest release passes.
 */
export function findReleaseRefusal(input: { running: string; latest: ReleaseLookup }): ConversionRefusal | undefined {
  const { running, latest } = input;
  if (!latest.ok) {
    return {
      path: STORE_PATH,
      reason: `the newest kb release could not be looked up, so kb convert cannot tell whether this kb is current: ${latest.message}`,
    };
  }
  const order = compareReleaseVersions(running, latest.version);
  if (order !== undefined && order >= 0) return undefined;
  return {
    path: STORE_PATH,
    reason: `kb ${running} is not the newest release, ${latest.version}; run "npx --yes @williamthorsen/kb@latest convert" instead`,
  };
}

/**
 * Looks up the version of the newest published release of `@williamthorsen/kb` on the npm registry, failing after
 * 10 seconds. A network error, a timeout, a status other than 200, and a body without a string `version` each fail.
 */
export async function lookupLatestRelease(): Promise<ReleaseLookup> {
  try {
    const response = await fetch(LATEST_RELEASE_URL, { signal: AbortSignal.timeout(10_000) });
    if (response.status !== 200) return { ok: false, message: `${LATEST_RELEASE_URL} answered ${response.status}` };
    const body: unknown = await response.json();
    const version = isRecord(body) ? body['version'] : undefined;
    if (typeof version !== 'string') return { ok: false, message: `${LATEST_RELEASE_URL} did not name a version` };
    return { ok: true, version };
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
}

// region | Helpers

/** Matches a release version, `x.y.z`, capturing its three parts. */
const RELEASE_VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

/**
 * Compares two release versions, returning a negative number when `left` is older, zero when they are equal, and a
 * positive number when `left` is newer; returns `undefined` when either is not a release version.
 */
function compareReleaseVersions(left: string, right: string): number | undefined {
  const leftParts = parseReleaseVersion(left);
  const rightParts = parseReleaseVersion(right);
  if (leftParts === undefined || rightParts === undefined) return undefined;
  for (const [index, part] of leftParts.entries()) {
    const difference = part - (rightParts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Parses a release version into its three numeric parts, or returns `undefined` for any other value. */
function parseReleaseVersion(version: string): number[] | undefined {
  const match = RELEASE_VERSION.exec(version);
  return match === null ? undefined : match.slice(1).map(Number);
}

// endregion | Helpers
