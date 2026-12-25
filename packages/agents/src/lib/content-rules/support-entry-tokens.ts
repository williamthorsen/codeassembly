import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import type { ContentDefect } from '../content-defects.ts';
import type { SourceResolver } from '../content-sources.ts';
import { listMarkdownFilesRecursively } from '../fs-helpers.ts';
import { locateInvocationTokens } from '../invocation-tokens.ts';
import { listSupportEntries } from '../library-catalog.ts';
import { type RuleContext, toRootRelative } from './rule-context.ts';

/**
 * Reports each `{skill:…}` or `{subagent:…}` token in a support entry, required or optional, whose target the root
 * does not contain, against the entry. The closure walk reaches a support-entry token only through a host's link to
 * its section, and drops an optional one, so a token in an unlinked section or an optional token would otherwise point
 * to nothing unnoticed.
 *
 * `{rulebook:…}` tokens are out of scope: The render pass rejects one in a support entry outright.
 */
export async function findSupportEntryTokenDefects({
  root,
  resolver,
}: RuleContext): Promise<ReadonlyArray<ContentDefect>> {
  const defects: Array<ContentDefect> = [];
  const files = await listSupportEntryFiles(root);
  for (const file of files) {
    const relativePath = toRootRelative(root, file);
    let body: string;
    try {
      body = await readFile(file, 'utf8');
    } catch (error: unknown) {
      defects.push({ file: relativePath, kind: 'dependency', detail: describeError(error) });
      continue;
    }
    defects.push(...(await findUnresolvedTokens(body, relativePath, resolver)));
  }
  return defects;
}

// region | Helpers

/** Reports each skill or subagent token in a support entry whose target the root does not contain. */
async function findUnresolvedTokens(
  body: string,
  relativePath: string,
  resolver: SourceResolver,
): Promise<ReadonlyArray<ContentDefect>> {
  const defects: Array<ContentDefect> = [];
  const seen = new Set<string>();
  for (const token of locateInvocationTokens(body)) {
    if (token.kind === 'rulebook') {
      continue;
    }
    const written = `{${token.kind}${token.optional ? '?' : ''}:${token.slug}}`;
    if (seen.has(written)) {
      continue;
    }
    seen.add(written);
    if ((await resolver.resolve(token.kind, token.slug)) !== undefined) continue;

    const line = body.slice(0, token.index).split('\n').length;
    defects.push({
      file: relativePath,
      kind: 'dependency',
      detail: `Line ${line} invokes ${written}, which the content root does not contain.`,
    });
  }
  return defects;
}

/**
 * Lists every Markdown file under `skills/` that deploys as a support entry rather than as part of a skill. An entry is
 * a directory or a plain file, so the walk decides on what the entry is rather than on its name.
 */
async function listSupportEntryFiles(root: string): Promise<ReadonlyArray<string>> {
  const skillsDir = path.join(root, 'skills');
  const files: Array<string> = [];
  const entries = await listSupportEntries(skillsDir);
  for (const entry of entries) {
    const target = path.join(skillsDir, entry);
    if ((await stat(target)).isDirectory()) {
      files.push(...(await listMarkdownFilesRecursively(target)));
    } else if (target.endsWith('.md')) {
      files.push(target);
    }
  }
  return files;
}

// endregion | Helpers
