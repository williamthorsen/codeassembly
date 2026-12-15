import type { StoreVisibility } from '../config/config-schema.ts';
import type { Finding } from '../types.ts';
import { buildVaultIndex, type VaultIndex } from './build-vault-index.ts';
import { countNewlines, lookupKey, type ScannedWikilink, scanWikilinks } from './wikilink-parse.ts';

/**
 * Checks whole-vault integrity over a type-blind note set: unresolved `[[link]]` targets and basename collisions.
 * Does not project any records or read any frontmatter: A note is just its path and body.
 *
 * A `[[Target]]` whose basename resolves to zero notes is an error (`wikilinks.unresolved`), reported at its
 * file-absolute line. A basename shared by two or more notes is a single vault-wide warning (`wikilinks.basename`),
 * reported once per basename independent of whether any link references it. An ambiguous link (a basename that several
 * notes share) is not flagged per-link: The vault-wide basename warning subsumes it.
 *
 * A `[[store:Target]]` resolves against `options.foreignStores` instead, and is never added to this store's own
 * basename index, so the basename warning stays store-scoped. Without `options`, a qualified target is treated as a
 * bare one. A `verbatim` note is indexed but its body is not scanned.
 */
export function checkVaultIntegrity(notes: readonly VaultIntegrityNote[], options?: VaultIntegrityOptions): Finding[] {
  const vaultIndex = buildVaultIndex(notes);
  return [...linkFindings(notes, vaultIndex, options), ...basenameFindings(vaultIndex)];
}

/** What a check run found when it looked up a store named by one of its links. */
export type ForeignStore =
  /** The name does not match any entry in the merged registry. */
  | { status: 'unknown' }
  /** The store is registered but cannot be read on this machine, so its links are unverifiable rather than broken. */
  | { status: 'unavailable'; reason: string }
  /** Because the store is less shareable than the source, a link into it would widen disclosure. */
  | { status: 'disallowed'; visibility: StoreVisibility }
  /** The store was read; `index` contains its basenames. */
  | { status: 'resolved'; index: VaultIndex };

/** A note reduced to what vault integrity inspects. */
export interface VaultIntegrityNote {
  /** Path or label from which the note was read; used as the index value and the finding path. */
  path: string;
  /** The note body (everything after the frontmatter block). */
  body: string;
  /** 1-based file line where the body begins, so that link findings report file-absolute lines. */
  bodyStartLine: number;
  /**
   * Whether the body is a verbatim external document rather than the store's own prose. Its links are not checked,
   * because the store cannot fix them, and the note remains a link target.
   */
  verbatim?: boolean;
}

/** What a run needs to evaluate a store-qualified link. */
export interface VaultIntegrityOptions {
  /** What the run found for each store name that qualifies one of its links, keyed by that name. */
  foreignStores: ReadonlyMap<string, ForeignStore>;
  /** The visibility of the store being checked, which decides the direction that a qualified link may take. */
  sourceVisibility: StoreVisibility;
}

// region | Helpers

/** Emits one warning per basename shared by two or more notes, listing the colliding paths in sorted order. */
function basenameFindings(vaultIndex: VaultIndex): Finding[] {
  const findings: Finding[] = [];
  for (const key of vaultIndex.keys().toArray().toSorted()) {
    const paths = vaultIndex.get(key);
    if (paths === undefined || paths.size < 2) continue;
    const sortedPaths = [...paths].toSorted();
    findings.push({
      path: sortedPaths[0] ?? key,
      rule: 'wikilinks.basename',
      severity: 'warning',
      message: `basename "${key}" is shared by ${sortedPaths.length} notes: ${sortedPaths.join(', ')}`,
    });
  }
  return findings;
}

/** Describes why a store-qualified link failed to resolve, or `undefined` when it resolved. */
function describeForeignDefect(
  store: string,
  target: string,
  options: VaultIntegrityOptions,
): Pick<Finding, 'rule' | 'severity' | 'message'> | undefined {
  const link = `[[${store}:${target}]]`;
  const foreignStore = options.foreignStores.get(store);
  // A store absent from the map was never looked up, so nothing is known about it and nothing is reported. The
  // caller that skipped the lookup reports why.
  if (foreignStore === undefined) return undefined;
  if (foreignStore.status === 'unknown') {
    return {
      rule: 'wikilinks.unknown-store',
      severity: 'error',
      message: `${link} names the store "${store}", which is not declared by any kb.yaml registry entry`,
    };
  }
  if (foreignStore.status === 'unavailable') {
    return {
      rule: 'wikilinks.store-unavailable',
      severity: 'warning',
      message: `${link} targets the store "${store}", which could not be read here: ${foreignStore.reason}`,
    };
  }
  if (foreignStore.status === 'disallowed') {
    return {
      rule: 'wikilinks.disallowed-store',
      severity: 'error',
      message: `${link} targets "${store}", a ${foreignStore.visibility} store, which a ${options.sourceVisibility} store may not link into: The link discloses the target's title`,
    };
  }

  const resolved = foreignStore.index.get(lookupKey(target));
  if (resolved !== undefined && resolved.size > 0) return undefined;
  return {
    rule: 'wikilinks.unresolved',
    severity: 'error',
    message: `${link} does not resolve to any note in the store "${store}"`,
  };
}

/** Describes why a store-local link failed to resolve, or `undefined` when it resolved. */
function describeLocalDefect(
  target: string,
  vaultIndex: VaultIndex,
): Pick<Finding, 'rule' | 'severity' | 'message'> | undefined {
  const resolved = vaultIndex.get(lookupKey(target));
  if (resolved !== undefined && resolved.size > 0) return undefined;
  return {
    rule: 'wikilinks.unresolved',
    severity: 'error',
    message: `[[${target}]] does not resolve to any vault note`,
  };
}

/** Rejoins a scanned link's store qualifier to its target, for a caller resolving the whole string store-locally. */
function joinTarget(link: ScannedWikilink): string {
  return link.store === undefined ? link.target : `${link.store}:${link.target}`;
}

/** Flags every link yielded by {@link scanWikilinks} that fails to resolve, reported at its file-absolute line. */
function linkFindings(
  notes: readonly VaultIntegrityNote[],
  vaultIndex: VaultIndex,
  options: VaultIntegrityOptions | undefined,
): Finding[] {
  const findings: Finding[] = [];
  for (const note of notes) {
    if (note.verbatim === true) continue;
    for (const link of scanWikilinks(note.body)) {
      const defect =
        link.store === undefined || options === undefined
          ? describeLocalDefect(joinTarget(link), vaultIndex)
          : describeForeignDefect(link.store, link.target, options);
      if (defect === undefined) continue;

      findings.push({
        path: note.path,
        line: note.bodyStartLine + countNewlines(note.body, link.offset),
        ...defect,
      });
    }
  }
  return findings;
}

// endregion | Helpers
