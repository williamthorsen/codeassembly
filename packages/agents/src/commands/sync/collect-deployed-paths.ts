import { existsSync } from 'node:fs';
import path from 'node:path';

import type { DeployedFileKind } from '../../deployed-sizes/types.ts';
import { readDirEntriesRecursively } from '../../lib/fs-helpers.ts';
import { artifactTargetsHarness, resolveHarnessPaths } from '../../lib/harness.ts';
import { SOURCE_SUPPORT_DIR } from '../../lib/link-anchor.ts';
import { getManifestPath, readManifest } from '../../lib/manifest.ts';
import type { ResolvedSkill } from '../../lib/skill-deploy.ts';
import type { HarnessId } from '../../lib/types.ts';
import type { SyncDomain } from './sync-domain.ts';

/** Sentinel hash under which the install manifest records a directory rather than a file. */
const DIRECTORY_HASH_PREFIX = 'sha256:dir:';

/** Filename of a deployed skill's body, at the root of the directory under which the skill deploys. */
const SKILL_FILENAME = 'SKILL.md';

/**
 * What a deployed file is to a harness. `skill` and `subagent` mark the two files whose `description` a harness reads
 * into every session's listing; `other` covers everything a harness reads only once something opens it.
 */
export type DeployedFileRole = 'other' | 'skill' | 'subagent';

/**
 * Maps a declared source's name to the canonical directory from which it resolves. One mapping covers all three
 * artifact types, since every resolved artifact already names the source from which it came.
 */
export type ResolveSourceRoot = (source: string) => string | undefined;

/**
 * The authored Markdown behind one deployed document, and the tree against which its include directives resolved.
 * Report-time provenance alone, from which a measurement reads the partials that the document inlines; a snapshot
 * does not record it.
 */
export interface AuthoredSource {
  /** Absolute path of the authored file. */
  readonly file: string;
  /** Absolute content root against which the file's include directives resolved. */
  readonly contentRoot: string;
  /** Name of the declared source owning the content root. */
  readonly sourceName: string;
}

/** One deployed file: where it is, the key under which it is recorded, and whether a harness loads it into context. */
export interface DeployedPath {
  /**
   * Deployed path relative to the harness home, or to the domain base for a file deployed outside it, prefixed by
   * the harness that loads it.
   */
  readonly key: string;
  readonly absPath: string;
  readonly kind: DeployedFileKind;
  readonly role: DeployedFileRole;
  readonly harnessId: HarnessId;
  /**
   * Canonical directory of the source from which the artifact resolved, or `undefined` for a file not backed by any
   * declared artifact: an install-manifest entry or a source-support delivery. Report-time provenance alone, which
   * lets a report decide whether the reader can edit what a deployed file came from; a snapshot does not record it.
   */
  readonly sourceRoot: string | undefined;
  /**
   * The authored Markdown that this file rendered from, on the three authored bodies alone (a skill's `SKILL.md`, a
   * rulebook-delivered skill's `SKILL.md`, and a subagent file). `undefined` on every file that does not render
   * from a single authored document: an asset, a delivered support entry, and a manifest-contributed file.
   */
  readonly authored: AuthoredSource | undefined;
}

/**
 * The parts of a sync plan that name what a deployment wrote. Declared as the fields that collection reads rather
 * than as the whole plan, so that the signature states its inputs and a test constructs them.
 */
export interface DeployedPathSources {
  readonly ambientHosts: ReadonlyArray<{ readonly hostPath: string }>;
  readonly harnessSkillTargets: ReadonlyArray<{ readonly harnessId: HarnessId; readonly skillsDir: string }>;
  readonly harnessSubagentTargets: ReadonlyArray<{ readonly harnessId: HarnessId; readonly subagentsDir: string }>;
  readonly resolved: ReadonlyArray<{
    readonly skill: boolean;
    readonly skillName: string;
    readonly source: string;
    readonly srcPath: string;
    readonly contentRoot: string;
    readonly targetHarnesses?: ReadonlyArray<HarnessId>;
  }>;
  readonly resolvedSkills: ReadonlyArray<ResolvedSkill>;
  readonly resolvedSubagents: ReadonlyArray<{
    readonly slug: string;
    readonly source: string;
    readonly srcPath: string;
    readonly contentRoot: string;
  }>;
  readonly sourceSupportPlans: ReadonlyArray<{
    readonly sourcesRoot: string;
    readonly destDir: string;
    readonly entries: ReadonlyArray<{ readonly relPath: string }>;
    readonly kind: 'deliver' | 'retract' | 'none';
  }>;
  readonly targets: { readonly harnessIds: ReadonlyArray<HarnessId> };
}

/**
 * What every path collected by one pass shares: the harness that loads it, the base against which its key resolves,
 * and the source root that the pass attributes its files to.
 */
interface CollectionContext {
  readonly harnessId: HarnessId;
  readonly base: string;
  readonly sourceRoot: string | undefined;
  /** The authored source that the pass attributes its one authored body to, absent when the pass has none. */
  readonly authored: AuthoredSource | undefined;
}

/** One deployment's measurable surface: the files it wrote, and the guidance files whose ambient region it fills. */
export interface DeployedPathSet {
  readonly files: ReadonlyArray<DeployedPath>;
  /** Guidance files hosting an ambient region, measured by that region rather than by their whole bytes. */
  readonly ambientHostPaths: ReadonlyArray<string>;
  /** Whether the install manifest was invalid, which leaves the files that `install` deployed out of `files`. */
  readonly invalidManifest: boolean;
}

/**
 * Collects the set of deployed files to measure, from the sync plan and, in the home domain, from the install
 * manifest. Membership comes from what the two commands recorded writing rather than from a walk of the harness tree,
 * which contains far more than CodeAssembly deploys.
 *
 * A skill deploys as a directory, so the entries inside each directory that the plan names are read. That walk is
 * bounded by the directories that the plan already owns, which leaves a plugin skill and a hand-authored one
 * unreachable from it.
 *
 * The install manifest contributes in the home domain alone, since `install` resolves its paths under the home
 * directory and the CLI does not pass any other base. A repo-domain collection reads the plan alone, whose
 * `sourceSupportPlans` cover that domain's `skills/_data/`.
 */
export async function collectDeployedPaths(
  plan: DeployedPathSources,
  domain: SyncDomain,
  homeDir: string,
  resolveSourceRoot: ResolveSourceRoot,
): Promise<DeployedPathSet> {
  const base = domain.ambient === 'harness-home' ? homeDir : domain.baseDir;
  const collected = new Map<string, DeployedPath>();

  for (const target of plan.harnessSkillTargets) {
    const { harnessId, skillsDir } = target;
    const skillDirs = [
      ...plan.resolvedSkills
        .filter((skill) => artifactTargetsHarness(skill, harnessId))
        .map((skill) => ({
          dir: skill.slug,
          authored: describeAuthoredSource({ ...skill, srcPath: path.join(skill.srcDir, SKILL_FILENAME) }),
        })),
      ...plan.resolved
        .filter((rulebook) => rulebook.skill && artifactTargetsHarness(rulebook, harnessId))
        .map((rulebook) => ({ dir: rulebook.skillName, authored: describeAuthoredSource(rulebook) })),
    ];
    for (const { dir, authored } of skillDirs) {
      const context = { harnessId, base, sourceRoot: resolveSourceRoot(authored.sourceName), authored };
      await collectDirectory(collected, path.join(skillsDir, dir), context, true);
    }
    // Delivered support entries are named file by file, so they are read from the plan rather than walked.
    const sourcesRoot = path.join(skillsDir, SOURCE_SUPPORT_DIR);
    for (const supportPlan of plan.sourceSupportPlans) {
      if (supportPlan.kind !== 'deliver' || supportPlan.sourcesRoot !== sourcesRoot) {
        continue;
      }
      for (const entry of supportPlan.entries) {
        const destPath = path.join(supportPlan.destDir, ...entry.relPath.split('/'));
        addPath(collected, destPath, { harnessId, base, sourceRoot: undefined, authored: undefined });
      }
    }
  }

  for (const target of plan.harnessSubagentTargets) {
    for (const subagent of plan.resolvedSubagents) {
      const context = {
        harnessId: target.harnessId,
        base,
        sourceRoot: resolveSourceRoot(subagent.source),
        authored: describeAuthoredSource(subagent),
      };
      addPath(collected, path.join(target.subagentsDir, `${subagent.slug}.md`), context, 'subagent');
    }
  }

  const invalidManifest =
    domain.ambient === 'harness-home' && (await collectManifestPaths(collected, plan.targets.harnessIds, homeDir));

  return {
    files: collected.values().toArray(),
    ambientHostPaths: plan.ambientHosts.map((host) => host.hostPath),
    invalidManifest,
  };
}

// region | Helpers

/**
 * Records one deployed file under its absolute path, dropping one already collected: The skill walk and the install
 * manifest can name one file twice, and a size vector counts each file once.
 */
function addPath(
  collected: Map<string, DeployedPath>,
  absPath: string,
  context: CollectionContext,
  role: DeployedFileRole = 'other',
): void {
  if (collected.has(absPath)) {
    return;
  }
  collected.set(absPath, {
    key: resolveKey(absPath, context.harnessId, context.base),
    absPath,
    kind: classifyFile(absPath),
    role,
    harnessId: context.harnessId,
    sourceRoot: context.sourceRoot,
    // The authored body is the one file of the pass that renders from an authored document; every other file the
    // pass collects is an asset beside it or a support entry, and attributes nothing.
    authored: role === 'other' ? undefined : context.authored,
  });
}

/**
 * Classifies a deployed file by extension: `.md` is a document, everything else an asset. The question is whether a
 * harness loads the file into context, which follows from the file's role rather than from what it contains.
 */
function classifyFile(absPath: string): DeployedFileKind {
  return path.extname(absPath).toLowerCase() === '.md' ? 'document' : 'asset';
}

/**
 * Records every file inside one deployed directory, at every depth. An absent directory contributes nothing.
 *
 * `skillRoot` marks the directory as a deployed skill, whose `SKILL.md` contains the description that a harness lists;
 * a directory walked from the install manifest does not name a skill and passes it as false.
 */
async function collectDirectory(
  collected: Map<string, DeployedPath>,
  dir: string,
  context: CollectionContext,
  skillRoot: boolean,
): Promise<void> {
  const entries = await readDirEntriesRecursively(dir);
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const isSkillBody = skillRoot && entry.parentPath === dir && entry.name === SKILL_FILENAME;
    addPath(collected, path.join(entry.parentPath, entry.name), context, isSkillBody ? 'skill' : 'other');
  }
}

/**
 * Records what `install` deployed into each targeted harness, reading the manifest's entries rather than the tree,
 * and returns whether the manifest was invalid. A directory entry is walked to its files. An entry naming a file that
 * a later command removed contributes nothing, which keeps a manifest left stale by an uninstall from failing the
 * measurement that follows.
 */
async function collectManifestPaths(
  collected: Map<string, DeployedPath>,
  harnessIds: ReadonlyArray<HarnessId>,
  homeDir: string,
): Promise<boolean> {
  const { invalid, manifest } = await readManifest(getManifestPath(homeDir));
  for (const harnessId of harnessIds) {
    const { harnessHome } = resolveHarnessPaths(harnessId, homeDir);
    const entries = manifest.harnesses[harnessId]?.entries ?? [];
    for (const entry of entries) {
      const absPath = path.join(harnessHome, entry.relativePath);
      const context = { harnessId, base: homeDir, sourceRoot: undefined, authored: undefined };
      if (entry.contentHash.startsWith(DIRECTORY_HASH_PREFIX)) {
        await collectDirectory(collected, absPath, context, false);
        continue;
      }
      if (existsSync(absPath)) {
        addPath(collected, absPath, context);
      }
    }
  }
  return invalid;
}

/** Names the authored Markdown behind one resolved artifact, and the content root against which it resolved. */
function describeAuthoredSource(artifact: {
  readonly srcPath: string;
  readonly contentRoot: string;
  readonly source: string;
}): AuthoredSource {
  return { file: artifact.srcPath, contentRoot: artifact.contentRoot, sourceName: artifact.source };
}

/**
 * Resolves the key under which a deployed file is recorded. The harness prefix keeps two harnesses' copies of one
 * skill distinct, which a bare deployed path would merge.
 */
function resolveKey(absPath: string, harnessId: HarnessId, base: string): string {
  const { harnessHome } = resolveHarnessPaths(harnessId, base);
  const relative = path.relative(harnessHome, absPath);
  const scoped = relative.startsWith('..') ? path.relative(base, absPath) : relative;
  return `${harnessId}/${scoped.split(path.sep).join('/')}`;
}

// endregion | Helpers
