import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { writeIfChanged } from './fs-helpers.ts';
import type { RenderedSkillEntry } from './skill-transform.ts';
import { isEnoent } from './type-guards.ts';

/**
 * Materializes a rendered entry tree into `destDir`: Markdown entries are written from their transformed text, assets
 * are copied verbatim from source.
 *
 * The write is byte-stable, so re-deploying unchanged content does not change the filesystem: Unchanged files are left
 * untouched, and destination files that the source no longer contains (along with any directory left empty by their
 * removal) are pruned. Callers wanting a marker or any other per-file transform apply it to the entries first. This
 * function stays the one place that writes a rendered tree to the filesystem.
 */
export async function writeRenderedTree(destDir: string, entries: ReadonlyArray<RenderedSkillEntry>): Promise<void> {
  await mkdir(destDir, { recursive: true });
  await pruneOrphans(destDir, '', new Set(entries.map((entry) => entry.relPath)));

  for (const entry of entries) {
    const destPath = path.join(destDir, entry.relPath);
    await mkdir(path.dirname(destPath), { recursive: true });
    await (entry.kind === 'markdown'
      ? writeIfChanged(destPath, entry.content)
      : copyFileIfChanged(entry.srcPath, destPath));
  }
}

/**
 * Lists the files under `destDir` that `writeRenderedTree` would prune for `entries`, as paths relative to `destDir`,
 * so that a preview names exactly the removals of the write. A missing `destDir` lists nothing.
 */
export async function listOrphanedFiles(
  destDir: string,
  entries: ReadonlyArray<RenderedSkillEntry>,
): Promise<ReadonlyArray<string>> {
  const orphaned: Array<string> = [];
  try {
    await collectOrphans(destDir, '', new Set(entries.map((entry) => entry.relPath)), orphaned);
  } catch (error: unknown) {
    if (isEnoent(error)) {
      return [];
    }
    throw error;
  }
  return orphaned;
}

// region | Helpers

/** Accumulates into `orphaned` every file under `relDir` absent from `expectedFiles`, as `pruneOrphans` removes them. */
async function collectOrphans(
  destDir: string,
  relDir: string,
  expectedFiles: ReadonlySet<string>,
  orphaned: Array<string>,
): Promise<void> {
  const entries = await readdir(path.join(destDir, relDir), { withFileTypes: true });
  for (const entry of entries) {
    const rel = relDir === '' ? entry.name : `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      await collectOrphans(destDir, rel, expectedFiles, orphaned);
    } else if (!expectedFiles.has(rel)) {
      orphaned.push(rel);
    }
  }
}

/** Copies `srcPath` to `destPath` only when the bytes differ, so that unchanged files are left untouched. */
async function copyFileIfChanged(srcPath: string, destPath: string): Promise<void> {
  const desired = await readFile(srcPath);
  const current = await readFileOrUndefined(destPath);
  if (current?.equals(desired)) {
    return;
  }
  await writeFile(destPath, desired);
}

/**
 * Removes every destination file absent from `expectedFiles`, then any directory left empty by those removals, so
 * dropped files (and the directories that contained them) do not linger across re-deploys.
 */
async function pruneOrphans(destDir: string, relDir: string, expectedFiles: ReadonlySet<string>): Promise<void> {
  const entries = await readdir(path.join(destDir, relDir), { withFileTypes: true });
  for (const entry of entries) {
    const rel = relDir === '' ? entry.name : `${relDir}/${entry.name}`;
    const absPath = path.join(destDir, rel);
    if (entry.isDirectory()) {
      await pruneOrphans(destDir, rel, expectedFiles);
      if ((await readdir(absPath)).length === 0) {
        await rm(absPath, { recursive: true, force: true });
      }
    } else if (!expectedFiles.has(rel)) {
      await rm(absPath, { force: true });
    }
  }
}

/** Reads a file as a buffer, returning `undefined` when it does not exist. */
async function readFileOrUndefined(filePath: string): Promise<Buffer | undefined> {
  try {
    return await readFile(filePath);
  } catch (error: unknown) {
    if (isEnoent(error)) {
      return;
    }
    throw error;
  }
}

// endregion | Helpers
