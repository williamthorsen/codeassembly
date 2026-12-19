import type { Dirent } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

import type { ContentDefect } from './content-defects.ts';
import { type DelegateDeclaration, type DelegateSlotDeclaration, listDelegateSlots } from './delegate-slots.ts';
import { expandIncludes } from './directive-expander.ts';
import { artifactTargetsHarness } from './harness.ts';
import { isSkippedSkillEntry } from './skill-transform.ts';
import type { HarnessId } from './types.ts';

/** A delegate skill to check: its slug, the file that a defect names, its declaration, and the harnesses it targets. */
export interface DelegateEntry {
  readonly slug: string;
  readonly file: string;
  readonly delegate: DelegateDeclaration;
  readonly targetHarnesses?: ReadonlyArray<HarnessId>;
}

/** The delegate slots that one skill or subagent body declares once its includes are expanded. */
export interface SlotBody {
  readonly file: string;
  readonly declarations: ReadonlyArray<DelegateSlotDeclaration>;
}

/**
 * Reports the delegate defects that no single body's render can see: a slot declared with two different sets, a
 * delegate whose platform is outside its slot's set, two delegates for one slot and platform on a harness that both
 * deploy to, and, when `requireDeclaredSlot` is set, a delegate whose slot no body declares. The set check compares
 * every body with every delegate, whatever harnesses each targets.
 */
export function findDelegateDefects(input: {
  readonly delegates: ReadonlyArray<DelegateEntry>;
  readonly bodies: ReadonlyArray<SlotBody>;
  readonly harnessIds: ReadonlyArray<HarnessId>;
  readonly requireDeclaredSlot: boolean;
}): ReadonlyArray<ContentDefect> {
  const defects: Array<ContentDefect> = [];

  const setBySlot = new Map<string, { readonly platforms: ReadonlyArray<string>; readonly file: string }>();
  for (const { file, declarations } of input.bodies) {
    for (const { name, platforms } of declarations) {
      const first = setBySlot.get(name);
      if (first === undefined) {
        setBySlot.set(name, { platforms, file });
      } else if (first.platforms.join(',') !== platforms.join(',')) {
        defects.push({
          file,
          kind: 'invocation',
          detail:
            `Declares delegate slot "${name}" with the set [${platforms.join(', ')}], but ${first.file} declares it ` +
            `with [${first.platforms.join(', ')}]. Declare one slot with one set.`,
        });
      }
    }
  }

  for (const { file, delegate } of input.delegates) {
    const declared = setBySlot.get(delegate.slot);
    if (declared === undefined) {
      if (input.requireDeclaredSlot) {
        defects.push({
          file,
          kind: 'invocation',
          detail: `Serves delegate slot "${delegate.slot}", which no skill or subagent in the content root declares.`,
        });
      }
    } else if (!declared.platforms.includes(delegate.platform)) {
      defects.push({
        file,
        kind: 'invocation',
        detail:
          `Serves platform "${delegate.platform}" of delegate slot "${delegate.slot}", whose set in ` +
          `${declared.file} is [${declared.platforms.join(', ')}].`,
      });
    }
  }

  defects.push(...findConflictDefects(input.delegates, input.harnessIds));
  return defects;
}

/**
 * Lists the delegate slots that a body declares once its includes are expanded, or `undefined` when the body does not
 * expand or parse: Its render reports that failure, so it is not reported again here.
 */
export async function readSlotBody(file: string, contentRoot: string): Promise<SlotBody | undefined> {
  try {
    const expanded = await expandIncludes(path.join(contentRoot, file), contentRoot);
    return { file: file.split(path.sep).join('/'), declarations: listDelegateSlots(expanded, file) };
  } catch {
    return undefined;
  }
}

/**
 * Lists the delegate slots of every Markdown file that a skill directory renders, `skillDir` being relative to
 * `contentRoot`: A slot fills in any of them, so each is a body that declares it. A file that does not expand or parse
 * is left out, as `readSlotBody` leaves it.
 */
export async function readSkillSlotBodies(skillDir: string, contentRoot: string): Promise<ReadonlyArray<SlotBody>> {
  const bodies: Array<SlotBody> = [];
  const files = await listRenderedMarkdownFiles(skillDir, contentRoot);
  for (const file of files) {
    const body = await readSlotBody(file, contentRoot);
    if (body !== undefined) {
      bodies.push(body);
    }
  }
  return bodies;
}

// region | Helpers

/** Reports each slot and platform that two or more delegates serve on a harness to which each of them deploys. */
function findConflictDefects(
  delegates: ReadonlyArray<DelegateEntry>,
  harnessIds: ReadonlyArray<HarnessId>,
): ReadonlyArray<ContentDefect> {
  const conflicts = new Map<string, { file: string; slugs: ReadonlyArray<string>; harnesses: Array<HarnessId> }>();
  for (const harnessId of harnessIds) {
    const byKey = new Map<string, Array<DelegateEntry>>();
    for (const entry of delegates) {
      if (!artifactTargetsHarness(entry, harnessId)) {
        continue;
      }

      const key = `${entry.delegate.slot}\0${entry.delegate.platform}`;
      byKey.set(key, [...(byKey.get(key) ?? []), entry]);
    }
    for (const [key, entries] of byKey) {
      if (entries.length < 2) {
        continue;
      }
      const slugs = entries.map((entry) => entry.slug).toSorted();
      const id = `${key}\0${slugs.join(',')}`;
      const known = conflicts.get(id);
      if (known === undefined) {
        const [first] = entries.toSorted((a, b) => a.slug.localeCompare(b.slug));
        conflicts.set(id, { file: first?.file ?? '.', slugs, harnesses: [harnessId] });
      } else {
        known.harnesses.push(harnessId);
      }
    }
  }

  return [...conflicts].map(([id, { file, slugs, harnesses }]): ContentDefect => {
    const [slot, platform] = id.split('\0', 2);
    return {
      file,
      kind: 'collision',
      detail:
        `Delegates ${slugs.join(', ')} all serve platform "${platform ?? ''}" of delegate slot "${slot ?? ''}" on ` +
        `${harnesses.join(', ')}. Deploy one delegate per slot and platform.`,
    };
  });
}

/** Lists the entries of `dir` sorted by name, or none when `dir` cannot be read. */
async function readDirEntriesSorted(dir: string): Promise<ReadonlyArray<Dirent>> {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.toSorted((a, b) => a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

/** Lists the Markdown files under `dir`, relative to `contentRoot`, that a skill render reaches, in sorted order. */
async function listRenderedMarkdownFiles(dir: string, contentRoot: string): Promise<ReadonlyArray<string>> {
  const files: Array<string> = [];
  const entries = await readDirEntriesSorted(path.join(contentRoot, dir));
  for (const entry of entries) {
    if (isSkippedSkillEntry(entry.name)) {
      continue;
    }
    const relPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listRenderedMarkdownFiles(relPath, contentRoot)));
    } else if (entry.name.endsWith('.md')) {
      files.push(relPath);
    }
  }
  return files;
}

// endregion | Helpers
