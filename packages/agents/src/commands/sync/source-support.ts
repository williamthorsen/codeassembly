import { existsSync } from 'node:fs';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { type ContentDefect, foldHarnessDefects, type HarnessDefect } from '../../lib/content-defects.ts';
import { CONTENT_MANIFEST_FILENAME, readContentRootManifest } from '../../lib/content-root-manifest.ts';
import {
  findGuidanceTemplateRoots,
  renderGuidanceTemplateFile,
  resolveGuidanceTemplateDir,
} from '../../lib/guidance-template.ts';
import { createSkillLinkAnchor, resolveSupportNamespaceRoot, SOURCE_SUPPORT_DIR } from '../../lib/link-anchor.ts';
import { listOrphanedFiles } from '../../lib/rendered-tree.ts';
import type { RenderedSkillEntry } from '../../lib/skill-transform.ts';
import { collectSupportCitations, matchSupportEntries, selectSupportEntries } from '../../lib/support-citations.ts';
import {
  deploySourceSupport,
  listUndeclaredSourceSupport,
  renderSourceSupport,
  retractUndeclaredSourceSupport,
  type SourceSupportOutcome,
} from '../../lib/support-deploy.ts';
import type { HarnessId } from '../../lib/types.ts';
import type { HarnessSkillTarget, ResolveAnchorContext } from './render-contexts.ts';
import type { RenderedTexts } from './render-gates.ts';

/**
 * Lists the namespace paths that a real run would retract, one per targeted harness's support root, judged against
 * the tree left by delivery rather than the one on disk. The plans name both halves of that: which namespaces gain
 * content and which delivery empties.
 */
export async function planSourceSupportRetractions(
  targets: ReadonlyArray<HarnessSkillTarget>,
  plans: ReadonlyArray<SourceSupportPlan>,
): Promise<ReadonlyArray<string>> {
  const retractions: Array<string> = [];
  for (const sourcesRoot of resolveSupportRoots(targets)) {
    retractions.push(...(await listUndeclaredSourceSupport(sourcesRoot, resolveSupportOutcome(plans, sourcesRoot))));
  }
  return retractions;
}

/**
 * Delivers each source's skill support entries into that source's namespace under every targeted harness's skills dir,
 * then retracts the namespaces not claimed by any declared source. Delivery runs first so that a source that dropped
 * its last support entry leaves an empty namespace root for the retraction to retire in the same pass.
 */
export async function reconcileSourceSupport(
  targets: ReadonlyArray<HarnessSkillTarget>,
  plans: ReadonlyArray<SourceSupportPlan>,
): Promise<void> {
  for (const plan of plans) {
    await deploySourceSupport(plan.destDir, plan.entries);
  }
  // Rooted in the targets rather than the plans: A run that doesn't declare any source doesn't have any plans, and
  // its support roots are exactly the ones whose every namespace is now undeclared.
  for (const sourcesRoot of resolveSupportRoots(targets)) {
    await retractUndeclaredSourceSupport(sourcesRoot, resolveSupportOutcome(plans, sourcesRoot));
  }
}

/**
 * Renders, for each of `harnessIds`, the harness guidance that `install` writes to the harness home, so that the
 * support files that it cites are delivered by the home-domain run. Only the highest-precedence root that provides a
 * harness's template contributes, because `install` writes that root's template alone. A template that fails to render
 * is a defect, as it is for `install`.
 */
export async function renderHarnessGuidanceTexts(
  harnessIds: ReadonlyArray<HarnessId>,
  sources: ReadonlyArray<{ name: string; dir: string }>,
): Promise<{ texts: RenderedTexts; defects: ReadonlyArray<ContentDefect> }> {
  const texts = new Map<HarnessId, ReadonlyArray<string>>();
  const defects: Array<ContentDefect> = [];
  for (const harnessId of harnessIds) {
    const harnessTexts: Array<string> = [];
    texts.set(harnessId, harnessTexts);
    const owner = (await findGuidanceTemplateRoots(sources, harnessId)).at(0);
    if (owner === undefined) {
      continue;
    }
    for (const fileName of owner.fileNames) {
      if (!fileName.endsWith('.md')) {
        continue;
      }
      try {
        harnessTexts.push(await renderGuidanceTemplateFile(owner.root, harnessId, fileName));
      } catch (error: unknown) {
        defects.push({
          file: path.join(resolveGuidanceTemplateDir(owner.root.dir, harnessId), fileName),
          kind: 'render',
          detail: describeError(error),
        });
      }
    }
  }
  return { texts, defects };
}

/**
 * Renders every source's support entries for every targeted harness, keeps the ones that the harness's deployed bodies
 * cite or that the source's manifest declares under `support:`, and pairs the result with where it deploys.
 *
 * Rendering is the step that reveals a defect in a package's reference content, so calling this ahead of every write
 * fails the run, dry-run included, before anything is written. The gate, the dry-run preview, and the delivery pass
 * all read this one result, which keeps them from disagreeing about what a source provides and from rendering the same
 * content more than once.
 *
 * `citingTexts` holds the rendered bodies that the run deploys to each harness. A citation selects a file in the
 * namespace of the source whose anchor rendered it, and a selected file's own citations select more. A `support:`
 * entry that selects nothing is a defect, because the code that reads it would find nothing.
 */
export async function renderSourceSupportPlans(
  targets: ReadonlyArray<HarnessSkillTarget>,
  sources: ReadonlyArray<{ name: string; dir: string }>,
  resolveAnchorContext: ResolveAnchorContext,
  citingTexts: RenderedTexts,
): Promise<{ plans: ReadonlyArray<SourceSupportPlan>; defects: ReadonlyArray<ContentDefect> }> {
  const plans: Array<SourceSupportPlan> = [];
  const raised: Array<HarnessDefect> = [];
  const declaredBySource = new Map(
    await Promise.all(
      sources.map(async (source) => [source.name, (await readContentRootManifest(source.dir)).support] as const),
    ),
  );
  for (const target of targets) {
    const sourcesRoot = path.join(target.skillsDir, SOURCE_SUPPORT_DIR);
    const texts = citingTexts.get(target.harnessId) ?? [];
    for (const source of sources) {
      const destDir = path.join(sourcesRoot, source.name);
      const anchorContext = resolveAnchorContext(target.harnessId, source.name);
      let rendered: ReadonlyArray<RenderedSkillEntry>;
      try {
        rendered = await renderSourceSupport(source.dir, {
          ...target.deployContext,
          anchor: createSkillLinkAnchor(anchorContext),
        });
      } catch (error: unknown) {
        raised.push({
          harnessId: target.harnessId,
          defect: { file: path.join(source.dir, SOURCE_SUPPORT_DIR), kind: 'render', detail: describeError(error) },
        });
        continue;
      }
      const declared = declaredBySource.get(source.name) ?? [];
      for (const entry of declared) {
        if (matchSupportEntries(rendered, entry).length === 0) {
          raised.push({
            harnessId: target.harnessId,
            defect: {
              file: path.join(source.dir, CONTENT_MANIFEST_FILENAME),
              kind: 'root',
              detail: `support entry "${entry}" does not name any support file under skills/`,
            },
          });
        }
      }
      const namespaceRoot = resolveSupportNamespaceRoot(anchorContext);
      const cited = texts.flatMap((text) => collectSupportCitations(text, namespaceRoot));
      const entries = selectSupportEntries(rendered, [...declared, ...cited], namespaceRoot);
      const kind = resolveSupportVerdict(entries.length > 0, existsSync(destDir));
      plans.push({
        sourcesRoot,
        name: source.name,
        destDir,
        entries,
        kind,
        pruned: kind === 'deliver' ? await listOrphanedFiles(destDir, entries) : [],
      });
    }
  }
  return {
    plans,
    defects: foldHarnessDefects(
      raised,
      targets.map((target) => target.harnessId),
    ),
  };
}

/**
 * One source's selected support entries rendered for one harness, paired with the namespace directory into which they
 * deploy and what delivery will do there: write the entries, remove a namespace that the selection leaves empty, or
 * nothing at all. Including the verdict lets the preview describe the removals without re-deriving them from the tree
 * that delivery is about to change.
 */
export interface SourceSupportPlan {
  readonly sourcesRoot: string;
  readonly name: string;
  readonly destDir: string;
  readonly entries: ReadonlyArray<RenderedSkillEntry>;
  readonly kind: 'deliver' | 'retract' | 'none';
  /** The files, relative to `destDir`, that a delivery prunes because the selection no longer contains them. */
  readonly pruned: ReadonlyArray<string>;
}

// region | Helpers

/** Groups one support root's plans into what delivery leaves there: the namespaces with content, and the rest. */
function resolveSupportOutcome(plans: ReadonlyArray<SourceSupportPlan>, sourcesRoot: string): SourceSupportOutcome {
  const rooted = plans.filter((plan) => plan.sourcesRoot === sourcesRoot);
  return {
    surviving: rooted.filter((plan) => plan.kind === 'deliver').map((plan) => plan.name),
    emptied: rooted.filter((plan) => plan.kind !== 'deliver').map((plan) => plan.name),
  };
}

/** Lists the support root under which each targeted harness keeps its per-source namespaces. */
function resolveSupportRoots(targets: ReadonlyArray<HarnessSkillTarget>): ReadonlyArray<string> {
  return targets.map((target) => path.join(target.skillsDir, SOURCE_SUPPORT_DIR));
}

/**
 * Names what delivery does at a namespace directory, given whether its source provides content and whether it exists.
 */
function resolveSupportVerdict(shipsContent: boolean, destExists: boolean): SourceSupportPlan['kind'] {
  if (shipsContent) {
    return 'deliver';
  }
  return destExists ? 'retract' : 'none';
}

// endregion | Helpers
