import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { artifactFrontmatterPath } from '../artifact-types.ts';
import type { ContentDefect } from '../content-defects.ts';
import {
  type DelegateEntry,
  findDelegateDefects,
  readSkillSlotBodies,
  readSlotBody,
  type SlotBody,
} from '../delegate-slot-defects.ts';
import { readDelegateDeclaration } from '../dependency-frontmatter.ts';
import { enumerateCatalogSlugs } from '../library-catalog.ts';
import { readTargetHarnesses } from '../skill-deploy.ts';
import type { HarnessId } from '../types.ts';
import type { RuleContext } from './rule-context.ts';

/**
 * Reports the delegate defects of a content root across its files: each delegate checked against the slots that the
 * root's subagent bodies and skill Markdown files declare, and each slot against its other declarations. A malformed directive or
 * `delegate:` field is left to the render and resolution passes, which report it against its file.
 */
export async function findDelegateSlotDefects(
  { root }: RuleContext,
  harnessIds: ReadonlyArray<HarnessId>,
): Promise<ReadonlyArray<ContentDefect>> {
  const catalog = await enumerateCatalogSlugs(root);
  const delegates: Array<DelegateEntry> = [];
  const bodies: Array<SlotBody> = [];

  const skillSlugs = catalog.skill ?? [];
  const subagentSlugs = catalog.subagent ?? [];
  for (const slug of skillSlugs) {
    const file = artifactFrontmatterPath('skill', slug);
    const entry = await readDelegateEntry(root, file, slug);
    if (entry !== undefined) {
      delegates.push(entry);
    }
    bodies.push(...(await readSkillSlotBodies(path.dirname(file), root)));
  }
  for (const slug of subagentSlugs) {
    const body = await readSlotBody(artifactFrontmatterPath('subagent', slug), root);
    if (body !== undefined) {
      bodies.push(body);
    }
  }

  return findDelegateDefects({ delegates, bodies, harnessIds, requireDeclaredSlot: true });
}

// region | Helpers

/** Reads a skill's delegate entry, or `undefined` when it does not declare a valid `delegate:` field. */
async function readDelegateEntry(root: string, file: string, slug: string): Promise<DelegateEntry | undefined> {
  try {
    const content = await readFile(path.join(root, file), 'utf8');
    const delegate = readDelegateDeclaration(content);
    if (delegate === undefined) {
      return undefined;
    }
    const targetHarnesses = readTargetHarnesses(content, slug);
    const posixFile = file.split(path.sep).join('/');
    return targetHarnesses === undefined
      ? { slug, file: posixFile, delegate }
      : { slug, file: posixFile, delegate, targetHarnesses };
  } catch {
    return undefined;
  }
}

// endregion | Helpers
