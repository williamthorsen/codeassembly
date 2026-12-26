import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';

import { assertAnchorsResolve } from './anchor-resolution.ts';
import { ARTIFACT_TYPES } from './artifact-types.ts';
import type { ContentRootRef } from './content-root-manifest.ts';
import { expandIncludes } from './directive-expander.ts';
import { stripGuidanceHooks } from './guidance-hooks.ts';
import { HARNESSES } from './harness.ts';
import { listSupportEntries } from './library-catalog.ts';
import { createContentRootLinkAnchor } from './link-anchor.ts';
import { buildSourceReference, injectProvenanceMarker } from './marker-injector.ts';
import { rewriteMarkdownPaths, rewriteSkillsReferences, rewriteTemplateVariables } from './path-rewriter.ts';
import { isEnoent } from './type-guards.ts';
import type { HarnessId } from './types.ts';

/**
 * Reports the roots providing a guidance template for `harnessId`, highest precedence first, each paired with the file
 * names that it installs. A root provides a template when its `guidance/_harnesses/<harnessId>/` directory contains at
 * least one such file; a directory that is absent, or contains only dotfiles and subdirectories, provides nothing, so
 * it cannot shadow the root that would otherwise supply the harness.
 *
 * The file names are returned with the root so that selection and installation apply one definition of an installable
 * entry. Because `copyItem` copies a directory recursively and `computeContentHash` reads a file, an entry that the
 * two passes classified differently would be written to the harness home and then fail the hash that records it.
 *
 * Ownership is whole-directory rather than per file, which keeps the template's `guidance/shared/AGENTS.md`
 * include resolving inside the one root from which the template came.
 */
export async function findGuidanceTemplateRoots(
  roots: ReadonlyArray<ContentRootRef>,
  harnessId: HarnessId,
): Promise<ReadonlyArray<GuidanceTemplateRoot>> {
  const shipping: Array<GuidanceTemplateRoot> = [];
  for (const root of roots) {
    const fileNames = await listGuidanceTemplateFiles(root.dir, harnessId);
    if (fileNames.length > 0) {
      shipping.push({ root, fileNames });
    }
  }
  return shipping;
}

/** One content root providing a harness's guidance template, and the file names that it installs from there. */
export interface GuidanceTemplateRoot {
  readonly root: ContentRootRef;
  readonly fileNames: ReadonlyArray<string>;
}

/**
 * Lists the file names that a root's `guidance/_harnesses/<harnessId>/` template directory installs into the harness
 * home: its visible regular files. A directory that is absent, or that contains only dotfiles and subdirectories,
 * lists nothing.
 */
export async function listGuidanceTemplateFiles(rootDir: string, harnessId: HarnessId): Promise<ReadonlyArray<string>> {
  const templateDir = resolveGuidanceTemplateDir(rootDir, harnessId);
  let dirEntries: ReadonlyArray<string>;
  try {
    dirEntries = await readdir(templateDir);
  } catch (error: unknown) {
    if (isEnoent(error)) {
      return [];
    }
    throw error;
  }

  const fileNames: Array<string> = [];
  for (const entry of dirEntries) {
    if (entry.startsWith('.')) {
      continue;
    }
    if ((await stat(path.join(templateDir, entry))).isFile()) {
      fileNames.push(entry);
    }
  }
  return fileNames;
}

/**
 * Renders one Markdown file of a harness guidance template as `install` writes it to the harness home: includes
 * expanded against the owning root, guidance-hook declarations stripped, link targets and template variables
 * rewritten for the harness home, and the provenance marker stamped. A link target into `skills/` resolves into the
 * owning root's support namespace, as one in a body that `sync --global` deploys from that root does. The ambient
 * region is left as the template declares it. Throws on a broken include, a malformed hook, or an anchor that names
 * nothing.
 */
export async function renderGuidanceTemplateFile(
  root: ContentRootRef,
  harnessId: HarnessId,
  fileName: string,
): Promise<string> {
  const config = HARNESSES[harnessId];
  const sourceLabel = `guidance/_harnesses/${harnessId}/${fileName}`;
  const srcPath = path.join(resolveGuidanceTemplateDir(root.dir, harnessId), fileName);

  const expanded = stripGuidanceHooks(await expandIncludes(srcPath, root.dir), sourceLabel);
  assertAnchorsResolve(expanded, sourceLabel);
  const anchor = createContentRootLinkAnchor({
    deployedSkillDirs: new Set(),
    domainBase: '~',
    homeDir: config.homeDir,
    skillsDirName: config.skillsDirName,
    supportEntries: new Set(await listSupportEntries(path.join(root.dir, ARTIFACT_TYPES.skill.contentPath))),
    supportNamespace: root.name,
  });
  const pathRewritten = rewriteSkillsReferences(rewriteMarkdownPaths(expanded, fileName, anchor), (target) =>
    anchor(`skills/${target}`),
  );
  const rewritten = rewriteTemplateVariables(pathRewritten, {
    guidanceFileName: config.guidanceFileName,
    harnessId: config.id,
    homeDir: config.homeDir,
  });
  return injectProvenanceMarker(rewritten, buildSourceReference(root, sourceLabel));
}

/** Resolves the directory under `rootDir` from which a harness's guidance template installs. */
export function resolveGuidanceTemplateDir(rootDir: string, harnessId: HarnessId): string {
  return path.join(rootDir, 'guidance', '_harnesses', harnessId);
}
