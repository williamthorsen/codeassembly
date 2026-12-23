import type { DelegateCatalog } from '../../lib/delegate-slots.ts';
import type { GuidanceHookFills } from '../../lib/guidance-hooks.ts';
import { artifactTargetsHarness, HARNESSES, resolveHarnessPaths } from '../../lib/harness.ts';
import { loadHarnessOverlay } from '../../lib/harness-overlay.ts';
import { buildRulebookInvocationCatalog, type RulebookInvocationCatalog } from '../../lib/invocation-tokens.ts';
import { createContentRootLinkAnchor, type LinkAnchorContext } from '../../lib/link-anchor.ts';
import type { ResolveLinkAnchor } from '../../lib/path-rewriter.ts';
import type { ResolvedRulebook } from '../../lib/rulebook-deploy.ts';
import type { ResolveRulebookContext, RulebookRenderContext } from '../../lib/rulebook-transform.ts';
import type { ResolvedSkill } from '../../lib/skill-deploy.ts';
import type { SkillDeployContext } from '../../lib/skill-transform.ts';
import type { SubagentDeployContext } from '../../lib/subagent-deploy.ts';
import type { HarnessId } from '../../lib/types.ts';

/** Separates the parts of a composite cache key: a NUL cannot occur in a harness id or in a path. */
const CACHE_KEY_DELIMITER = '\u{0}';

/**
 * Builds the resolver of anchor inputs for one harness and one owning source. `rulebookSkillDirs` maps each harness to
 * the skill directories that the rulebook-delivery pass writes there, keyed by slug; `resolvedSkills` is filtered per
 * harness, because a declared skill may target only some. `supportEntriesBySource` maps each declared source's name to
 * the support entries that it provides.
 */
export function createAnchorContextResolver(
  resolvedSkills: ReadonlyArray<ResolvedSkill>,
  rulebookSkillDirs: ReadonlyMap<HarnessId, ReadonlyMap<string, string>>,
  domainBase: string,
  supportEntriesBySource: ReadonlyMap<string, ReadonlySet<string>>,
): ResolveAnchorContext {
  return (harnessId, supportNamespace) => {
    const config = HARNESSES[harnessId];
    return {
      supportEntries: supportEntriesBySource.get(supportNamespace) ?? new Set(),
      supportNamespace,
      deployedSkillDirs: new Set([
        ...resolvedSkills.filter((skill) => artifactTargetsHarness(skill, harnessId)).map((skill) => skill.slug),
        ...(rulebookSkillDirs.get(harnessId)?.values() ?? []),
      ]),
      domainBase,
      guidanceFileName: config.guidanceFileName,
      homeDir: config.homeDir,
      skillsDirName: config.skillsDirName,
    };
  };
}

/**
 * Builds a memoized reader of the subagent frontmatter overlay, keyed on the harness and the content root from which
 * a subagent resolved. Memoized because every subagent from one source reads the same overlay, and the pre-write
 * render gate reads each of them a second time.
 */
export function createOverlayLoader(): ResolveOverlay {
  const cache = new Map<string, Promise<string>>();
  return (harnessId, contentRoot) => {
    const key = `${harnessId}${CACHE_KEY_DELIMITER}${contentRoot}`;
    const cached = cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const loading = loadHarnessOverlay(contentRoot, HARNESSES[harnessId]);
    cache.set(key, loading);
    return loading;
  };
}

/** Builds the resolver of one harness's rulebook render context, anchored through `resolveAnchorContext`. */
export function createRulebookContextResolver(
  resolved: ReadonlyArray<ResolvedRulebook>,
  resolveAnchorContext: ResolveAnchorContext,
): ResolveRulebookContext {
  return (harnessId, supportNamespace) =>
    buildRulebookRenderContext(
      harnessId,
      resolved,
      createContentRootLinkAnchor(resolveAnchorContext(harnessId, supportNamespace)),
    );
}

/**
 * One targeted harness's id and project-local skills dir paired with the per-harness inputs that the skill transform
 * needs.
 */
export interface HarnessSkillTarget {
  readonly harnessId: HarnessId;
  readonly skillsDir: string;
  /** Everything but the anchor, which the owning source decides and so is supplied per skill. */
  readonly deployContext: Omit<SkillDeployContext, 'anchor'>;
}

/**
 * One targeted harness's project-local subagents dir paired with the per-harness inputs that the deploy transform
 * needs.
 */
export interface HarnessSubagentTarget {
  readonly harnessId: HarnessId;
  readonly subagentsDir: string;
  /** Everything but the anchor and the overlay, which the owning source decides and so are supplied per subagent. */
  readonly deployContext: Omit<SubagentDeployContext, 'anchor' | 'overlayYaml'>;
}

/**
 * Resolves the anchor inputs for one harness and one owning source. The owner is a per-artifact input rather than a
 * per-harness one, because only it distinguishes a link into one source's support tree from the same target written
 * by an artifact of another source.
 */
export type ResolveAnchorContext = (harnessId: HarnessId, supportNamespace: string) => LinkAnchorContext;

/**
 * Reads the frontmatter overlay that one harness applies to subagents resolved from `contentRoot`. Source-scoped
 * rather than per-harness: A subagent merges against the overlay of the root from which it came, so a subagent from a
 * source without an overlay merges against nothing.
 */
export type ResolveOverlay = (harnessId: HarnessId, contentRoot: string) => Promise<string>;

/**
 * Resolves one harness's project-local skills dir together with the per-harness inputs that the skill transform
 * needs: the link anchor, the home-dir segment, and the harness ID. Passing `projectRoot` as the base keeps delivery
 * project-scoped.
 */
export function resolveSkillTarget(
  harnessId: HarnessId,
  projectRoot: string,
  rulebooks: RulebookInvocationCatalog,
  guidanceHookFills: GuidanceHookFills | undefined,
  delegates: DelegateCatalog,
): HarnessSkillTarget {
  const harnessConfig = HARNESSES[harnessId];
  return {
    harnessId,
    skillsDir: resolveHarnessPaths(harnessId, projectRoot).skillsDir,
    deployContext: {
      guidanceFileName: harnessConfig.guidanceFileName,
      homeDir: harnessConfig.homeDir,
      harnessId: harnessConfig.id,
      skillSigil: harnessConfig.skillSigil,
      subagentSigil: harnessConfig.subagentSigil,
      rulebooks,
      guidanceHookFills,
      delegates,
    },
  };
}

/**
 * Resolves one harness's project-local subagents dir together with the per-harness inputs that the deploy transform
 * needs: the link anchor, the home-dir segment, and the harness id. Passing `projectRoot` as the base keeps delivery
 * project-scoped.
 */
export function resolveSubagentTarget(
  harnessId: HarnessId,
  projectRoot: string,
  rulebooks: RulebookInvocationCatalog,
  guidanceHookFills: GuidanceHookFills | undefined,
  delegates: DelegateCatalog,
): HarnessSubagentTarget {
  const harnessConfig = HARNESSES[harnessId];
  return {
    harnessId,
    subagentsDir: resolveHarnessPaths(harnessId, projectRoot).subagentsDir,
    deployContext: {
      guidanceFileName: harnessConfig.guidanceFileName,
      homeDir: harnessConfig.homeDir,
      harnessId: harnessConfig.id,
      skillSigil: harnessConfig.skillSigil,
      subagentSigil: harnessConfig.subagentSigil,
      rulebooks,
      guidanceHookFills,
      delegates,
    },
  };
}

// region | Helpers

/**
 * The per-harness inputs on which a rulebook render depends: the harness config's own segments and sigils, and the
 * anchor through which its link targets resolve.
 */
function buildRulebookRenderContext(
  harnessId: HarnessId,
  resolved: ReadonlyArray<ResolvedRulebook>,
  anchor: ResolveLinkAnchor,
): RulebookRenderContext {
  const config = HARNESSES[harnessId];
  return {
    anchor,
    guidanceFileName: config.guidanceFileName,
    homeDir: config.homeDir,
    harnessId: config.id,
    skillSigil: config.skillSigil,
    subagentSigil: config.subagentSigil,
    rulebooks: buildRulebookInvocationCatalog(resolved, harnessId),
  };
}

// endregion | Helpers
