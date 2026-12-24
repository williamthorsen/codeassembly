import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { findCloseMatch } from '@williamthorsen/toolbelt.strings/candidate';

import { ARTIFACT_TYPES, artifactFrontmatterPath } from '../lib/artifact-types.ts';
import { resolveDeclaration } from '../lib/codeassembly-manifest.ts';
import { createSourceResolver, type SourceResolver } from '../lib/content-sources.ts';
import { describeMissingSource, resolveDeclaredSources } from '../lib/declared-sources.ts';
import type { ArtifactDependencies } from '../lib/dependency-frontmatter.ts';
import {
  expandCollectionMembers,
  resolveClosureWithCollections,
  type ResolvedClosure,
} from '../lib/dependency-resolver.ts';
import { listVisibleMarkdownFiles } from '../lib/fs-helpers.ts';
import type { ReportLine } from '../lib/report-line.ts';
import { UsageError } from '../lib/usage-error.ts';

/**
 * What one collection contains and what declaring it deploys, as `library show-collection --json` prints it. `source`
 * and `dir` name the source from which the collection resolved; `membership` names the computed token when the
 * collection declares one.
 */
export interface CollectionDetail {
  readonly slug: string;
  readonly source: string;
  readonly dir: string;
  readonly membership: 'explicit' | '@library' | '@unclaimed';
  readonly members: {
    readonly rulebooks: ReadonlyArray<string>;
    readonly skills: ReadonlyArray<string>;
    readonly subagents: ReadonlyArray<string>;
    readonly collections: ReadonlyArray<string>;
  };
  readonly deploys: {
    readonly rulebooks: ReadonlyArray<string>;
    readonly skills: ReadonlyArray<string>;
    readonly subagents: ReadonlyArray<string>;
  };
}

/** Maps a membership kind to the value that the detail publishes: the token as a collection's author writes it. */
const MEMBERSHIP_VALUES = { explicit: 'explicit', library: '@library', unclaimed: '@unclaimed' } as const;

/**
 * Resolves the collection `slug` through the sources declared by the chain that `sync` reads from `cwd`, or by the home
 * chain when `global` is set, and returns its detail with a report line for each declared source whose directory is
 * missing. Throws a `UsageError` when no declared source provides the collection, and an `Error` naming the collection
 * when its closure does not resolve.
 */
export async function buildCollectionDetail(
  slug: string,
  options: { global: boolean },
  cwd: string,
  homeDir: string,
): Promise<{ detail: CollectionDetail; reports: ReadonlyArray<ReportLine> }> {
  const baseDir = options.global ? homeDir : cwd;
  const domain = options.global ? 'home' : 'project';
  const { missingSources, roots, sources } = await resolveDeclaredSources({
    baseDir,
    declaration: await resolveDeclaration({ cwd: baseDir, domain }),
  });
  const reports = missingSources.map(describeMissingSource);

  const resolver = createSourceResolver(sources);
  const resolved = await resolver.resolve('collection', slug);
  if (resolved === undefined) {
    throw new UsageError(describeUnknownCollection(slug, await listCollectionSlugs(roots)));
  }

  const label = `collection ${slug}`;
  const content = await readFile(path.join(resolved.dir, artifactFrontmatterPath('collection', slug)), 'utf8');
  const { kind, edges } = await expandCollectionMembers(content, resolved.dir, label);

  const closure = await resolveCollectionClosure(slug, resolver);

  const detail: CollectionDetail = {
    slug,
    source: resolved.source,
    dir: path.resolve(resolved.dir),
    membership: MEMBERSHIP_VALUES[kind],
    members: {
      rulebooks: sortSlugs(edges.rulebook),
      skills: sortSlugs(edges.skill),
      subagents: sortSlugs(edges.subagent),
      collections: sortSlugs(edges.collection),
    },
    deploys: {
      rulebooks: sortSlugs(closure.rulebooks),
      skills: sortSlugs(closure.skills),
      subagents: sortSlugs(closure.subagents),
    },
  };
  return { detail, reports };
}

// region | Helpers

/** Builds the usage error for an unknown collection slug, naming the closest declared slug when one is close. */
function describeUnknownCollection(slug: string, candidates: ReadonlyArray<string>): string {
  const match = findCloseMatch(slug, candidates);
  const suggestion = match === undefined ? '' : ` Did you mean "${match}"?`;
  return `No declared source provides a collection named "${slug}".${suggestion} Run \`codeassembly library list\` to see every collection.`;
}

/** Lists the collection slugs (file basenames) that the roots provide, deduplicated and sorted. */
async function listCollectionSlugs(roots: ReadonlyArray<{ readonly dir: string }>): Promise<Array<string>> {
  const slugs = new Set<string>();
  for (const root of roots) {
    const files = await listVisibleMarkdownFiles(path.join(root.dir, ARTIFACT_TYPES.collection.contentPath));
    for (const file of files) {
      slugs.add(path.basename(file, '.md'));
    }
  }
  return [...slugs].toSorted();
}

/** Resolves what declaring the collection `slug` deploys, naming the collection when a member does not resolve. */
async function resolveCollectionClosure(slug: string, resolver: SourceResolver): Promise<ResolvedClosure> {
  try {
    return await resolveClosureWithCollections({ collection: [slug] }, resolver);
  } catch (error: unknown) {
    throw new Error(`Cannot resolve collection "${slug}": ${describeError(error)}`, { cause: error });
  }
}

/** Returns a sorted copy of `slugs`, or an empty list when the type is absent. */
function sortSlugs(slugs: ArtifactDependencies[keyof ArtifactDependencies]): Array<string> {
  return [...(slugs ?? [])].toSorted();
}

// endregion | Helpers
