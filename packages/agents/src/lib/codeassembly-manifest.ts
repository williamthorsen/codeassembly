import { readFile } from 'node:fs/promises';
import path from 'node:path';

import type { ArtifactType } from './artifact-types.ts';
import {
  type DeclarationDomain,
  type DeclarationReference,
  type DeclarationSource,
  type GuidanceHookBindings,
  parseCodeAssemblyFile,
  type TypeDeclaration,
} from './codeassembly-schema.ts';
import { resolveScopeChain } from './scope-chain.ts';
import { resolveSourcePath } from './source-path.ts';

/** A declared reference after combining the scope chain, its `resolve-from` resolved to an absolute directory. */
export interface DeclaredReference {
  readonly name: string;
  readonly package: string;
  readonly path: string;
  readonly summary: string;
  readonly resolveFrom: string;
  /** The chain file whose entry won, named by a defect that the reference raises. */
  readonly declaredIn: string;
}

/** A tracked-guidance target from the committed project file, its path normalized and relative to the project root. */
export interface DeclaredTrackedGuidance {
  readonly path: string;
  readonly rulebooks: ReadonlyArray<string>;
  /** The chain file that declares the target, named by a defect that the target raises. */
  readonly declaredIn: string;
}

/** A declared source after combining the scope chain: a path resolved to a directory, or a package to locate. */
export type ResolvedSource =
  { readonly name: string; readonly dir: string } | { readonly name: string; readonly package: string };

/** The effective slugs that a project declares per artifact type, after combining the scope chain. */
export interface ResolvedDeclaration {
  readonly rulebooks: ReadonlyArray<string>;
  readonly skills: ReadonlyArray<string>;
  readonly subagents: ReadonlyArray<string>;
  /** Dependency-only aggregates, which the caller expands into the deployable types. */
  readonly collections: ReadonlyArray<string>;
  /**
   * The declared content sources in precedence order (highest first): a path source resolved to an absolute directory,
   * and a package source left unresolved, as `packages` is.
   */
  readonly sources: ReadonlyArray<ResolvedSource>;
  /**
   * The declared package names in precedence order (highest first), left unresolved: Locating one probes
   * `node_modules`, which is filesystem work that the caller does.
   */
  readonly packages: ReadonlyArray<string>;
  /**
   * The names dropped by a tier and not re-adopted by any higher tier, distinguishing "declined" from "never
   * mentioned".
   */
  readonly declinedPackages: ReadonlyArray<string>;
  /**
   * The package names that any tier's `sources:` entries name, including one that a higher tier remaps to a path: The
   * project still consumes that package as a source, so it is not a candidate for adoption through `packages`.
   */
  readonly sourcePackages: ReadonlyArray<string>;
  /** The declared references in precedence order (highest first), left unresolved against `node_modules`. */
  readonly references: ReadonlyArray<DeclaredReference>;
  /**
   * Each bound hook name mapped to the rulebooks bound to it, in declaration order. A hook dropped by every binding is
   * absent rather than empty, so its presence means something is bound.
   */
  readonly guidanceHooks: ReadonlyMap<string, ReadonlyArray<string>>;
  /** The tracked-guidance targets, in declaration order. */
  readonly trackedGuidance: ReadonlyArray<DeclaredTrackedGuidance>;
  /**
   * Each slug, per type, mapped to the chain files that declare it, in chain order, so a caller reporting an
   * unresolvable slug can name the file to edit.
   */
  readonly declaredIn: Readonly<Record<ArtifactType, ReadonlyMap<string, ReadonlyArray<string>>>>;
}

/**
 * Resolves the effective set of slugs that a project declares per artifact type, by combining every
 * `codeassembly.yaml` in the scope chain from lowest to highest precedence in a single pass. Each tier contributes
 * additively via `use`; `drop` subtracts an inherited slug; `root: true` discards every type's lower-precedence
 * contributions before that tier is applied. Each type accumulates independently.
 *
 * Returns the direct, unexpanded sets: A declared collection appears in `collections`, not yet expanded into its
 * members; the caller passes the result to the closure resolver for that. Returns `undefined` when
 * `codeassembly.yaml` does not exist anywhere in the chain: a total no-op for `sync`, distinct from a present-but-empty
 * declaration, which returns empty lists.
 *
 * `options.domain` names which tier pair the chain belongs to, deciding which keys the files may declare.
 */
export async function resolveDeclaration(options: {
  cwd: string;
  domain?: DeclarationDomain;
}): Promise<ResolvedDeclaration | undefined> {
  const chain = await resolveScopeChain('codeassembly.yaml', { cwd: options.cwd });
  if (chain.length === 0) {
    return undefined;
  }

  // A Map preserves first-seen order while deduplicating, and stores each slug's declaring files as its value;
  // `delete` implements `drop`, `clear` implements `root`.
  const rulebooks = new Map<string, Array<string>>();
  const skills = new Map<string, Array<string>>();
  const subagents = new Map<string, Array<string>>();
  const collections = new Map<string, Array<string>>();
  const packages = new Set<string>();
  const declinedPackages = new Set<string>();
  // Sources key on `name` so that a repeated name remaps the entry, whatever its form.
  const sources = new Map<string, ResolvedSource>();
  const sourcePackages = new Set<string>();
  const references = new Map<string, DeclaredReference>();
  // Each hook name accumulates its own binding set, so a tier binding to one hook leaves the others untouched.
  const guidanceHooks = new Map<string, Map<string, Array<string>>>();
  const trackedGuidance: Array<DeclaredTrackedGuidance> = [];
  for (const filePath of chain) {
    const declaration = parseCodeAssemblyFile(await readFile(filePath, 'utf8'), filePath, options.domain);
    if (declaration['tracked-guidance'].length > 0 && path.basename(filePath) !== 'codeassembly.yaml') {
      throw new Error(
        `Invalid codeassembly.yaml in ${filePath}: \`tracked-guidance\` is read only from the committed ` +
          '.agents/codeassembly.yaml, so that every checkout renders the same tracked files.',
      );
    }

    if (declaration.root) {
      rulebooks.clear();
      skills.clear();
      subagents.clear();
      collections.clear();
      packages.clear();
      declinedPackages.clear();
      sources.clear();
      sourcePackages.clear();
      references.clear();
      guidanceHooks.clear();
      trackedGuidance.length = 0;
    }
    accumulateType(rulebooks, declaration.rulebooks, filePath);
    accumulateType(skills, declaration.skills, filePath);
    accumulateType(subagents, declaration.subagents, filePath);
    accumulateType(collections, declaration.collections, filePath);
    accumulatePackages(packages, declinedPackages, declaration.packages);
    accumulateSources(sources, declaration.sources, path.dirname(filePath));
    for (const source of declaration.sources) {
      if (source.package !== undefined) {
        sourcePackages.add(source.package);
      }
    }
    accumulateReferences(references, declaration.references, filePath);
    accumulateGuidanceHooks(guidanceHooks, declaration['guidance-hooks'], filePath);
    const trackedTargets = declaration['tracked-guidance'];
    for (const target of trackedTargets) {
      trackedGuidance.push({
        path: path.posix.normalize(target.path),
        rulebooks: target.rulebooks,
        declaredIn: filePath,
      });
    }
  }

  return {
    rulebooks: rulebooks.keys().toArray(),
    skills: skills.keys().toArray(),
    subagents: subagents.keys().toArray(),
    collections: collections.keys().toArray(),
    // Both accumulate lowest-to-highest tier; reverse so that the highest tier and the last declaration within it
    // win, the precedence rule followed by every other block.
    packages: [...packages].toReversed(),
    declinedPackages: [...declinedPackages],
    sources: sources.values().toArray().toReversed(),
    sourcePackages: [...sourcePackages],
    references: references.values().toArray().toReversed(),
    guidanceHooks: buildGuidanceHookMap(guidanceHooks),
    trackedGuidance,
    declaredIn: { rulebook: rulebooks, skill: skills, subagent: subagents, collection: collections },
  };
}

// region | Helpers

/**
 * Applies one `guidance-hooks` block to the accumulator, one hook at a time. Each hook's block has the same
 * `use`/`drop` shape that an artifact type does and is accumulated by the same rule, so a binding behaves the way a
 * declaration elsewhere in the file does.
 */
function accumulateGuidanceHooks(
  effective: Map<string, Map<string, Array<string>>>,
  block: GuidanceHookBindings | undefined,
  filePath: string,
): void {
  const declared = Object.entries(block ?? {});
  for (const [hook, bindings] of declared) {
    const bound = effective.get(hook) ?? new Map<string, Array<string>>();
    accumulateType(bound, bindings, filePath);
    effective.set(hook, bound);
  }
}

/**
 * Applies one `packages` block's `use` and `drop` entries to the adopted and declined accumulators, keeping them
 * disjoint: Adopting a name clears any earlier decline, and declining one removes it from the adopted set. Tracking
 * declines separates a package that a project turned down from one that it has never mentioned.
 */
function accumulatePackages(adopted: Set<string>, declined: Set<string>, block: TypeDeclaration | undefined): void {
  const adoptions = block?.use ?? [];
  const declines = block?.drop ?? [];
  for (const entry of adoptions) {
    // Re-inserting after a delete moves a repeated name to the end, so its latest declaration sets its precedence.
    adopted.delete(entry.name);
    adopted.add(entry.name);
    declined.delete(entry.name);
  }
  for (const entry of declines) {
    adopted.delete(entry.name);
    declined.add(entry.name);
  }
}

/**
 * Accumulates each declared reference by `name`, resolving `resolve-from` against the directory that contains the
 * declaring file's `.agents/`. As for sources, a repeated name moves to the end, so a later declaration wins both the
 * fields and the position.
 */
function accumulateReferences(
  references: Map<string, DeclaredReference>,
  declared: ReadonlyArray<DeclarationReference>,
  filePath: string,
): void {
  const baseDir = path.dirname(path.dirname(filePath));
  for (const reference of declared) {
    references.delete(reference.name);
    references.set(reference.name, {
      name: reference.name,
      package: reference.package,
      path: reference.path,
      summary: reference.summary,
      resolveFrom: resolveSourcePath(reference['resolve-from'] ?? '.', baseDir),
      declaredIn: filePath,
    });
  }
}

/**
 * Accumulates each declared source by `name`, which defaults to the package name for a package source, resolving a
 * `path` against `fileDir`. Re-inserting after a delete moves a repeated name to the end of the map, so a later
 * (higher-precedence) declaration wins both the entry, whatever its form, and the position.
 */
function accumulateSources(
  sources: Map<string, ResolvedSource>,
  declared: ReadonlyArray<DeclarationSource>,
  fileDir: string,
): void {
  for (const source of declared) {
    const resolved: ResolvedSource =
      source.package === undefined
        ? { name: source.name, dir: resolveSourcePath(source.path, fileDir) }
        : { name: source.name ?? source.package, package: source.package };
    sources.delete(resolved.name);
    sources.set(resolved.name, resolved);
  }
}

/**
 * Applies one type's `use` (add) and `drop` (subtract) entries to its accumulator, in declaration order, recording
 * `filePath` as a declaring file of every added slug. A `drop` deletes the entry outright, so a slug's declaring
 * files never outlive the slug itself.
 */
function accumulateType(
  effective: Map<string, Array<string>>,
  block: TypeDeclaration | undefined,
  filePath: string,
): void {
  const additions = block?.use ?? [];
  const subtractions = block?.drop ?? [];
  for (const entry of additions) {
    const declaredIn = effective.get(entry.name) ?? [];
    // One file declaring a slug twice declares it once; a later tier declaring it appends that tier's file.
    if (declaredIn.at(-1) !== filePath) {
      declaredIn.push(filePath);
    }
    effective.set(entry.name, declaredIn);
  }
  for (const entry of subtractions) {
    effective.delete(entry.name);
  }
}

/**
 * Freezes the guidance-hook accumulator into its resolved form, omitting a hook emptied by a later tier. An empty
 * entry would be indistinguishable from a live binding at every call site downstream, where presence means that
 * something is bound.
 */
function buildGuidanceHookMap(
  accumulated: Map<string, Map<string, Array<string>>>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  return new Map(
    [...accumulated]
      .filter(([, bound]) => bound.size > 0)
      .map(([hook, bound]) => [hook, bound.keys().toArray()] as const),
  );
}

// endregion | Helpers
