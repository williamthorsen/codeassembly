import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { ARTIFACT_TYPE_VALUES, artifactFrontmatterPath, type ArtifactType } from './artifact-types.ts';
import { listUnclaimedArtifacts, readDispositionClaims } from './collection-dispositions.ts';
import type { ContentDefect } from './content-defects.ts';
import { describeSearchedLocations, type SourceResolver } from './content-sources.ts';
import {
  type ArtifactDependencies,
  type MembersResult,
  readDependencies,
  readInjectedRulebooks,
  readInjectedSkills,
  readMembers,
} from './dependency-frontmatter.ts';
import { expandIncludes } from './directive-expander.ts';
import { extractInvocationEdges, extractOptionalInvocationTargets } from './invocation-tokens.ts';
import { enumerateCatalogSlugs } from './library-catalog.ts';
import {
  type CarrierReader,
  collectLinkedSectionTargets,
  createSupportEntryCarrierReader,
} from './support-entry-sections.ts';

/** The directly-declared slugs per type that seed closure resolution; an absent type seeds nothing. */
export type DirectArtifacts = Partial<Record<ArtifactType, ReadonlyArray<string>>>;

/** The deployable closure: every rulebook, skill, and subagent reached from the seeds. Collections are never emitted. */
export interface ResolvedClosure {
  readonly rulebooks: ReadonlyArray<string>;
  readonly skills: ReadonlyArray<string>;
  readonly subagents: ReadonlyArray<string>;
}

/**
 * Reads a collection's `members:` from its file `content` and expands a computed token against `resolvedDir`, the
 * content root from which the collection resolved, so that a collection expands its own source rather than every
 * declared source. Returns the membership kind beside the expanded edges.
 */
export async function expandCollectionMembers(
  content: string,
  resolvedDir: string,
  label: string,
): Promise<{ kind: MembersResult['kind']; edges: ArtifactDependencies }> {
  const members = readMembers(content, label);
  switch (members.kind) {
    case 'explicit':
      return { kind: members.kind, edges: members.edges };
    case 'library':
      return { kind: members.kind, edges: await enumerateCatalogSlugs(resolvedDir) };
    case 'unclaimed':
      return { kind: members.kind, edges: await expandUnclaimedMembers(resolvedDir, label) };
  }
}

/**
 * Expands the directly-declared artifacts into their transitive closure, reading each visited artifact's edges -- a
 * collection's `members:`, every other type's `dependencies:`, a subagent's top-level `skills:` injection list, plus
 * the invocation tokens in a rulebook's, skill's, or subagent's body and the required tokens in every support-entry
 * section that the body links by fragment -- and following them across every type. The
 * result is deduped (a diamond dependency appears once) and acyclic -- a cycle throws an error naming the offending
 * path. A collection is a traversal-only node: Its members are followed, but the collection itself is dropped from
 * the deployable result. A referenced artifact that does not resolve from any source throws an error
 * naming its type and slug, the artifact that named it, and every location searched.
 */
export async function resolveClosure(direct: DirectArtifacts, resolver: SourceResolver): Promise<ResolvedClosure> {
  const { rulebooks, skills, subagents } = await resolveClosureWithCollections(direct, resolver);
  return { rulebooks, skills, subagents };
}

/**
 * Expands the directly-declared artifacts into their transitive closure as `resolveClosure` does, and also reports
 * every collection traversed on the way, seeds included.
 */
export async function resolveClosureWithCollections(
  direct: DirectArtifacts,
  resolver: SourceResolver,
): Promise<ResolvedClosure & { readonly collections: ReadonlyArray<string> }> {
  const reached: Record<ArtifactType, Set<string>> = {
    rulebook: new Set(),
    skill: new Set(),
    subagent: new Set(),
    collection: new Set(),
  };
  // The ancestors on the current DFS path; a node that reappears here closes a cycle.
  const onPath = new Set<string>();
  // One reader per content root, so that each support entry is listed and parsed once per run.
  const readers = new Map<string, CarrierReader>();

  /** Returns the support-entry reader for one content root, creating it on first use. */
  function readerFor(contentDir: string): CarrierReader {
    let reader = readers.get(contentDir);
    if (reader === undefined) {
      reader = createSupportEntryCarrierReader(contentDir);
      readers.set(contentDir, reader);
    }
    return reader;
  }

  /** Walks one artifact's edges depth-first, recording it as reached and throwing on a cycle. */
  async function visit(type: ArtifactType, slug: string, trail: ReadonlyArray<string>): Promise<void> {
    const id = `${type}:${slug}`;
    if (onPath.has(id)) {
      throw new Error(`Dependency cycle detected: ${[...trail, id].join(' → ')}`);
    }
    if (reached[type].has(slug)) {
      return;
    }
    reached[type].add(slug);

    onPath.add(id);
    const edges = await readArtifactEdges(type, slug, resolver, trail, readerFor);
    for (const edgeType of ARTIFACT_TYPE_VALUES) {
      const edgeSlugs = edges[edgeType] ?? [];
      for (const edgeSlug of edgeSlugs) {
        await visit(edgeType, edgeSlug, [...trail, id]);
      }
    }
    onPath.delete(id);
  }

  for (const type of ARTIFACT_TYPE_VALUES) {
    const slugs = direct[type] ?? [];
    for (const slug of slugs) {
      await visit(type, slug, []);
    }
  }

  return {
    collections: [...reached.collection],
    rulebooks: [...reached.rulebook],
    skills: [...reached.skill],
    subagents: [...reached.subagent],
  };
}

/**
 * Walks the dependency closure one seed at a time and unions what each reaches. `resolveClosure` throws on the first
 * bad edge, so seeding it with the whole catalog would report one defect and skip every artifact after it; per-seed
 * makes each failure attributable to the artifact that owns the edge and lets the remaining seeds resolve.
 */
export async function resolveSeedClosures(
  seeds: DirectArtifacts,
  resolver: SourceResolver,
): Promise<{ closure: ResolvedClosure; defects: ReadonlyArray<ContentDefect> }> {
  const defects: Array<ContentDefect> = [];
  const reached = { rulebook: new Set<string>(), skill: new Set<string>(), subagent: new Set<string>() };

  for (const type of ARTIFACT_TYPE_VALUES) {
    const slugs = seeds[type] ?? [];
    for (const slug of slugs) {
      const seed: DirectArtifacts = { [type]: [slug] };
      try {
        const closure = await resolveClosure(seed, resolver);
        for (const reachedSlug of closure.rulebooks) {
          reached.rulebook.add(reachedSlug);
        }
        for (const reachedSlug of closure.skills) {
          reached.skill.add(reachedSlug);
        }
        for (const reachedSlug of closure.subagents) {
          reached.subagent.add(reachedSlug);
        }
      } catch (error: unknown) {
        defects.push({
          file: artifactFrontmatterPath(type, slug),
          kind: 'dependency',
          detail: describeError(error),
        });
      }
    }
  }

  return {
    closure: {
      rulebooks: Array.from(reached.rulebook).toSorted(),
      skills: Array.from(reached.skill).toSorted(),
      subagents: Array.from(reached.subagent).toSorted(),
    },
    defects,
  };
}

// region | Helpers

/**
 * Throws when an optional invocation token in `body` names an artifact that does not resolve from any source or the
 * library. An optional target never becomes an edge, so the closure walk never visits it and nothing else would catch
 * a slug that a rename or a deletion left behind. The error names the artifact containing the token and every
 * location searched, matching what a required edge raises.
 */
async function assertOptionalTargetsResolve(body: string, referrer: string, resolver: SourceResolver): Promise<void> {
  const targets = extractOptionalInvocationTargets(body);
  const named: ReadonlyArray<{ type: ArtifactType; slug: string }> = [
    ...targets.skills.map((slug) => ({ type: 'skill' as const, slug })),
    ...targets.subagents.map((slug) => ({ type: 'subagent' as const, slug })),
  ];
  for (const { type, slug } of named) {
    if ((await resolver.resolve(type, slug)) === undefined) {
      throw new Error(
        `Optional ${type} "${slug}", named by ${referrer}, was not found in any of: ` +
          describeSearchedLocations(resolver, type, slug),
      );
    }
  }
}

/**
 * Expands an `'@unclaimed'` collection into the slugs of `root` that no disposition claims. A claim that cannot be read
 * throws, because the expansion would otherwise deploy an artifact whose claim it failed to see.
 */
async function expandUnclaimedMembers(root: string, label: string): Promise<ArtifactDependencies> {
  const claims = await readDispositionClaims(root);
  const [problem] = claims.problems;
  if (problem !== undefined) {
    throw new Error(`Cannot expand '@unclaimed' for ${label}: ${problem.file}: ${problem.detail}`);
  }
  return listUnclaimedArtifacts(claims);
}

/**
 * Reads one artifact's outgoing edges, resolving its owning directory through `resolver`. Throws a clear error naming
 * every location searched when the artifact does not resolve from any source, plus the artifact that
 * named it when `trail` contains one. A seed's trail is empty, and naming where a seed came from is its caller's job.
 * Every type resolves from any source.
 *
 * A collection's edges come from `members:`; every other type's come from `dependencies:`, unioned with the invocation
 * tokens in its include-expanded body and, for a subagent, its top-level `skills:` and `rulebooks:` injection lists.
 * Because a token is unioned from every body that renders one, a rulebook named only inline deploys, and a unioned
 * edge does not need a duplicate `dependencies:` declaration. A support entry is linked rather than inlined, so the
 * required tokens of each section that the body links by fragment are unioned too. An optional token does not
 * contribute an edge: Its target is resolved for existence and then dropped, so neither it nor its own dependencies
 * enter the closure.
 */
async function readArtifactEdges(
  type: ArtifactType,
  slug: string,
  resolver: SourceResolver,
  trail: ReadonlyArray<string>,
  readerFor: (contentDir: string) => CarrierReader,
): Promise<ArtifactDependencies> {
  const resolved = await resolver.resolve(type, slug);
  if (resolved === undefined) {
    const referrer = trail.at(-1);
    const referrerClause = referrer === undefined ? '' : `, named by ${referrer},`;
    throw new Error(
      `Referenced ${type} "${slug}"${referrerClause} was not found in any of: ` +
        describeSearchedLocations(resolver, type, slug),
    );
  }
  const filePath = path.join(resolved.dir, artifactFrontmatterPath(type, slug));
  const content = await readFile(filePath, 'utf8');

  const label = `${type} ${slug}`;
  if (type === 'collection') {
    return (await expandCollectionMembers(content, resolved.dir, label)).edges;
  }

  const dependencies = readDependencies(content, label, type);
  if (type === 'rulebook') {
    // Expand its includes to match the render surface, so a token inside an inlined partial becomes an edge for the
    // rulebook that inlines it.
    const expandedRulebook = await expandIncludes(filePath, resolved.dir);
    await assertOptionalTargetsResolve(expandedRulebook, `${type}:${slug}`, resolver);
    const tokens = extractInvocationEdges(expandedRulebook);
    const linked = await readLinkedSectionEdges(expandedRulebook, filePath, readerFor(resolved.dir));
    return {
      ...dependencies,
      rulebook: [...(dependencies.rulebook ?? []), ...tokens.rulebooks.filter((edge) => edge !== slug)],
      skill: [...(dependencies.skill ?? []), ...tokens.skills, ...linked.skills],
      subagent: [...(dependencies.subagent ?? []), ...tokens.subagents, ...linked.subagents],
    };
  }

  // For a skill or subagent, the frontmatter file is also the body file. Expand its includes to match the render
  // surface, then union the body's invocation tokens, the tokens of the support-entry sections that it links, and,
  // for a subagent, its `skills:` injection list into the declared dependencies. `visit` dedupes and detects cycles,
  // so the unions are emitted unfiltered; a slug named by both a token and `dependencies:` collapses to one visit.
  const expanded = await expandIncludes(filePath, resolved.dir);
  await assertOptionalTargetsResolve(expanded, `${type}:${slug}`, resolver);
  const bodyTokens = extractInvocationEdges(expanded);
  const linked = await readLinkedSectionEdges(expanded, filePath, readerFor(resolved.dir));
  const tokens = {
    rulebooks: bodyTokens.rulebooks,
    skills: [...bodyTokens.skills, ...linked.skills],
    subagents: [...bodyTokens.subagents, ...linked.subagents],
  };
  // A token that names its own artifact is a render-only self-reference, not a dependency: Drop it before it becomes
  // an edge and the cycle check sees it. Only a same-kind, same-slug token self-collides, so filter per kind. A
  // self-dependency declared in frontmatter is left untouched and still raises a cycle error.
  const bodySkills = type === 'skill' ? tokens.skills.filter((edge) => edge !== slug) : tokens.skills;
  const bodySubagents = type === 'subagent' ? tokens.subagents.filter((edge) => edge !== slug) : tokens.subagents;
  const injectedRulebooks = type === 'subagent' ? readInjectedRulebooks(content, label) : [];
  const injectedSkills = type === 'subagent' ? readInjectedSkills(content, label) : [];
  return {
    ...dependencies,
    // Unfiltered: a rulebook and a skill of the same slug are distinct artifacts, so a same-slug token here is a
    // genuine cross-type edge rather than the self-reference that the per-kind filters above drop.
    rulebook: [...(dependencies.rulebook ?? []), ...tokens.rulebooks, ...injectedRulebooks],
    skill: [...(dependencies.skill ?? []), ...bodySkills, ...injectedSkills],
    subagent: [...(dependencies.subagent ?? []), ...bodySubagents],
  };
}

/** Groups the targets of the support-entry sections that `body` links by kind, as `extractInvocationEdges` does. */
async function readLinkedSectionEdges(
  body: string,
  hostFile: string,
  readCarriers: CarrierReader,
): Promise<{ skills: ReadonlyArray<string>; subagents: ReadonlyArray<string> }> {
  const targets = await collectLinkedSectionTargets(body, hostFile, readCarriers);
  return {
    skills: targets.filter((target) => target.kind === 'skill').map((target) => target.slug),
    subagents: targets.filter((target) => target.kind === 'subagent').map((target) => target.slug),
  };
}

// endregion | Helpers
