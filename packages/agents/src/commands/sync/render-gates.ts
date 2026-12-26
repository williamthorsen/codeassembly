import { describeError } from '@williamthorsen/toolbelt.errors';

import { artifactFrontmatterPath, type ArtifactType } from '../../lib/artifact-types.ts';
import { type ContentDefect, foldHarnessDefects, type HarnessDefect } from '../../lib/content-defects.ts';
import { artifactTargetsHarness } from '../../lib/harness.ts';
import { createContentRootLinkAnchor, createSkillLinkAnchor } from '../../lib/link-anchor.ts';
import type { ResolvedRulebook } from '../../lib/rulebook-deploy.ts';
import { renderRulebookBody, type ResolveRulebookContext } from '../../lib/rulebook-transform.ts';
import type { ResolvedSkill } from '../../lib/skill-deploy.ts';
import { renderSkillDirectory } from '../../lib/skill-transform.ts';
import { renderSubagent, type ResolvedSubagent } from '../../lib/subagent-deploy.ts';
import type { HarnessId } from '../../lib/types.ts';
import type {
  HarnessSkillTarget,
  HarnessSubagentTarget,
  ResolveAnchorContext,
  ResolveOverlay,
} from './render-contexts.ts';

/**
 * Renders every declared skill against every targeted harness, so that a broken include or an unmapped tool
 * placeholder is reported before any file is written, and returns the rendered Markdown, which decides the support
 * files that the run delivers. The deploy pass re-renders at write time.
 */
export async function findDeclaredSkillRenderDefects(
  targets: ReadonlyArray<HarnessSkillTarget>,
  resolvedSkills: ReadonlyArray<ResolvedSkill>,
  resolveAnchorContext: ResolveAnchorContext,
): Promise<RenderGateResult> {
  const raised: Array<HarnessDefect> = [];
  const texts = new Map<HarnessId, Array<string>>();
  for (const target of targets) {
    const harnessTexts = readTextList(texts, target.harnessId);
    for (const skill of resolvedSkills) {
      if (!artifactTargetsHarness(skill, target.harnessId)) {
        continue;
      }
      try {
        const entries = await renderSkillDirectory(skill.srcDir, skill.slug, skill.contentRoot, {
          ...target.deployContext,
          anchor: createSkillLinkAnchor(resolveAnchorContext(target.harnessId, skill.source)),
        });
        for (const entry of entries) {
          if (entry.kind === 'markdown') {
            harnessTexts.push(entry.content);
          }
        }
      } catch (error: unknown) {
        raised.push(describeRenderDefect('skill', skill.slug, target.harnessId, error));
      }
    }
  }
  return {
    defects: foldHarnessDefects(
      raised,
      targets.map((target) => target.harnessId),
    ),
    texts,
  };
}

/**
 * Renders every declared subagent against every targeted harness, so that an unmapped tool placeholder or a rulebook
 * token is reported before any file is written, and returns the rendered bodies, which decide the support files that
 * the run delivers. `reconcileDeclaredSubagents` re-renders at write time.
 */
export async function findDeclaredSubagentRenderDefects(
  targets: ReadonlyArray<HarnessSubagentTarget>,
  resolvedSubagents: ReadonlyArray<ResolvedSubagent>,
  resolveAnchorContext: ResolveAnchorContext,
  resolveOverlay: ResolveOverlay,
): Promise<RenderGateResult> {
  const raised: Array<HarnessDefect> = [];
  const texts = new Map<HarnessId, Array<string>>();
  for (const target of targets) {
    const harnessTexts = readTextList(texts, target.harnessId);
    for (const subagent of resolvedSubagents) {
      try {
        const body = await renderSubagent(subagent, {
          ...target.deployContext,
          anchor: createContentRootLinkAnchor(resolveAnchorContext(target.harnessId, subagent.source)),
          overlayYaml: await resolveOverlay(target.harnessId, subagent.contentRoot),
        });
        harnessTexts.push(body);
      } catch (error: unknown) {
        raised.push(describeRenderDefect('subagent', subagent.slug, target.harnessId, error));
      }
    }
  }
  return {
    defects: foldHarnessDefects(
      raised,
      targets.map((target) => target.harnessId),
    ),
    texts,
  };
}

/**
 * Renders every resolved rulebook against each targeted harness that the rulebook targets, so that a link target that
 * the delivery pipeline cannot honor is reported before any file is written, and returns the rendered bodies, which
 * decide the support files that the run delivers. Every rulebook delivery (the ambient region, a rulebook skill, a
 * guidance-hook fill) renders the same body, and both delivery passes re-render at write time.
 */
export function findRulebookRenderDefects(
  harnessIds: ReadonlyArray<HarnessId>,
  resolved: ReadonlyArray<ResolvedRulebook>,
  resolveRulebookContext: ResolveRulebookContext,
): RenderGateResult {
  const raised: Array<HarnessDefect> = [];
  const texts = new Map<HarnessId, Array<string>>();
  for (const harnessId of harnessIds) {
    const harnessTexts = readTextList(texts, harnessId);
    for (const rulebook of resolved) {
      if (!artifactTargetsHarness(rulebook, harnessId)) {
        continue;
      }
      try {
        harnessTexts.push(
          renderRulebookBody(rulebook.body, rulebook.slug, resolveRulebookContext(harnessId, rulebook.source)),
        );
      } catch (error: unknown) {
        raised.push(describeRenderDefect('rulebook', rulebook.slug, harnessId, error));
      }
    }
  }
  return { defects: foldHarnessDefects(raised, harnessIds), texts };
}

/** Combines the rendered texts of several gates into one list per harness. */
export function mergeRenderedTexts(results: ReadonlyArray<RenderedTexts>): RenderedTexts {
  const merged = new Map<HarnessId, Array<string>>();
  for (const result of results) {
    for (const [harnessId, texts] of result) {
      readTextList(merged, harnessId).push(...texts);
    }
  }
  return merged;
}

/** The rendered bodies that a run deploys to each harness. */
export type RenderedTexts = ReadonlyMap<HarnessId, ReadonlyArray<string>>;

/** What a render gate reports: the defects that it found, and the text of every body that rendered. */
export interface RenderGateResult {
  readonly defects: ReadonlyArray<ContentDefect>;
  readonly texts: RenderedTexts;
}

// region | Helpers

/**
 * Builds one artifact's render defect, including the harness so that the fold can tell a body-local failure from a
 * scoped one.
 */
function describeRenderDefect(type: ArtifactType, slug: string, harnessId: HarnessId, error: unknown): HarnessDefect {
  return {
    harnessId,
    defect: { file: artifactFrontmatterPath(type, slug), kind: 'render', detail: describeError(error) },
  };
}

/** Returns the list that `texts` holds for `harnessId`, creating it when absent. */
function readTextList(texts: Map<HarnessId, Array<string>>, harnessId: HarnessId): Array<string> {
  const existing = texts.get(harnessId);
  if (existing !== undefined) {
    return existing;
  }
  const created: Array<string> = [];
  texts.set(harnessId, created);
  return created;
}

// endregion | Helpers
