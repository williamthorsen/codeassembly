import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { type Document, isMap, isPair, isScalar, type Pair, parseDocument } from 'yaml';

import { KbLoaderError } from '../config/kb-loader-error.ts';
import { writeAtomic } from '../filesystem/write-atomic.ts';
import { TAXONOMY_FILE } from '../layout/index.ts';
import { requireStoreWritable } from '../store/guard-store-write.ts';
import { isEnoent, isRecord } from '../type-guards.ts';
import type { KbRoot } from '../types.ts';
import { describeKeyDefect } from './taxonomy-schema.ts';

/** The blocks under which a taxonomy declares domains. */
const BLOCKS: ReadonlySet<string> = new Set(['domains', 'provisional']);

export interface TaxonomyDeclaration {
  /** The domain's assertions-root-relative slash-path. */
  path: string;
  /** The one-line description; when absent or empty, `writeTaxonomy` writes the key bare, without a description. */
  description?: string;
  /** Whether to declare under `provisional:` rather than `domains:`. */
  provisional: boolean;
}

/**
 * Declares domains in `.kb/taxonomy.yaml`, creating the file and either block as needed, and returns the paths added.
 *
 * Edits the parsed document rather than re-serializing a plain object, so existing comments, key order, and formatting
 * survive; a plain parse-and-stringify round trip would discard every comment in a hand-curated file. New keys
 * are appended to the end of their block in path order, and a block header left with nothing under it is filled in
 * place rather than moved.
 *
 * A path already declared by either block is skipped rather than overwritten. A repeat call adds nothing, and when
 * nothing is left to add, the file is not opened for writing at all. The write goes through the shared `writeAtomic`
 * helper, so an interrupted call cannot truncate the taxonomy.
 *
 * Throws a {@link KbLoaderError} on a malformed key, or on an existing file that cannot be safely appended to: one
 * that fails to parse, one whose top level is not a mapping, and one whose `domains` or `provisional` block contains
 * something other than a mapping. Throws a `KbWriteGuardError` when the store refuses this release's writes. Other I/O errors
 * propagate. The file is `kb`'s own configuration, which both store
 * layouts keep in `.kb/`.
 */
export async function writeTaxonomy(input: {
  kbRoot: KbRoot;
  declarations: readonly TaxonomyDeclaration[];
}): Promise<{ added: string[] }> {
  const path = join(input.kbRoot.path, TAXONOMY_FILE);

  // Validate every key before opening the file, so that a bad batch is rejected before any of it is written.
  for (const declaration of input.declarations) {
    const defect = describeKeyDefect(declaration.path);
    if (defect !== undefined) {
      throw new KbLoaderError(`${path}: domain "${declaration.path}" ${defect}`);
    }
  }

  await requireStoreWritable({ root: input.kbRoot.path });
  const document = await readDocument(path);
  const declared = readDeclaredPaths(document);

  const added: string[] = [];
  const byBlock = new Map<string, Array<[string, string | null]>>();
  for (const declaration of sortByPath(input.declarations)) {
    if (declared.has(declaration.path)) {
      continue;
    }
    declared.add(declaration.path);
    added.push(declaration.path);

    const block = declaration.provisional ? 'provisional' : 'domains';
    const description = declaration.description ?? '';
    const entries = byBlock.get(block) ?? [];
    entries.push([declaration.path, description === '' ? null : description]);
    byBlock.set(block, entries);
  }

  if (added.length === 0) {
    return { added };
  }

  for (const [block, entries] of byBlock) {
    declareInBlock({ document, block, entries });
  }

  // `nullStr` renders a description-less domain as a bare `engineering/tooling:` rather than an explicit `null`, which
  // is what a hand editor writes and what keeps a back-filled file readable.
  await writeAtomic(path, document.toString({ nullStr: '' }));
  return { added };
}

// region | Helpers

/**
 * Refuses a block containing a value that an append can neither extend nor safely replace. A block is either a
 * mapping of declarations or a header with nothing under it; a scalar or a sequence is content of the wrong type, and
 * rebuilding the block from the entries would discard whatever the author put there.
 */
function assertBlocksAppendable(document: Document, path: string): void {
  const contents = document.contents;
  if (!isMap(contents)) {
    return;
  }
  for (const pair of contents.items) {
    if (!isPair(pair) || !isScalar(pair.key) || typeof pair.key.value !== 'string') {
      continue;
    }
    if (!BLOCKS.has(pair.key.value) || isMap(pair.value) || isEmptyBlockValue(pair.value)) {
      continue;
    }
    throw new KbLoaderError(`${path}: "${pair.key.value}" must be a mapping of domain paths to descriptions`);
  }
}

/**
 * Adds a block's entries to the document.
 *
 * A block header left with nothing under it parses to a null value that cannot be descended into, so its value is
 * rebuilt from the entries, leaving the block in its place and carrying over any comment attached to the
 * value being replaced. An absent or already-populated block is appended to instead.
 */
function declareInBlock(input: {
  document: Document;
  block: string;
  entries: readonly (readonly [string, string | null])[];
}): void {
  const { document, block, entries } = input;

  const emptied = findEmptyBlock(document, block);
  if (emptied === undefined) {
    for (const [path, description] of entries) {
      document.setIn([block, path], description);
    }
    return;
  }

  // Move the comment to the block's key so that it stays on the header line; on the map it would render below the
  // first entry, reading as an annotation of that entry rather than of the block.
  const comment = isScalar(emptied.value) ? emptied.value.comment : undefined;
  if (typeof comment === 'string' && isScalar(emptied.key)) {
    emptied.key.comment = comment;
  }
  emptied.value = document.createNode(Object.fromEntries(entries));
}

/** Finds a block header declared with nothing under it, whose null value an append cannot descend into. */
function findEmptyBlock(document: Document, block: string): Pair | undefined {
  const contents = document.contents;
  if (!isMap(contents)) {
    return undefined;
  }
  for (const pair of contents.items) {
    if (isPair(pair) && isScalar(pair.key) && pair.key.value === block && isEmptyBlockValue(pair.value)) {
      return pair;
    }
  }
  return undefined;
}

/** Reports whether a block's value is a header with nothing under it rather than a mapping of declarations. */
function isEmptyBlockValue(value: unknown): boolean {
  return value === null || (isScalar(value) && value.value === null);
}

/**
 * Reads the taxonomy into an editable document, treating an absent file as an empty one. Refuses a file to which this
 * cannot safely append: rewriting a file with a parse error would discard whatever the parser could not read, a
 * non-mapping top level does not have a block to append to, and a block containing a scalar or a sequence contains
 * content that appending would destroy.
 */
async function readDocument(path: string): Promise<Document> {
  let text = '';
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    if (!isEnoent(error)) {
      throw error;
    }
  }

  const document = parseDocument(text);
  const firstError = document.errors[0];
  if (firstError !== undefined) {
    throw new KbLoaderError(`${path}: malformed YAML: ${describeError(firstError)}`, { cause: firstError });
  }
  if (document.contents !== null && !isMap(document.contents)) {
    throw new KbLoaderError(`${path}: top-level must be a mapping`);
  }
  assertBlocksAppendable(document, path);
  return document;
}

/**
 * Collects the paths that the two blocks already declare, so that an existing declaration is skipped rather than
 * overwritten.
 */
function readDeclaredPaths(document: Document): Set<string> {
  const paths = new Set<string>();
  const contents: unknown = document.toJS();
  if (!isRecord(contents)) {
    return paths;
  }

  for (const block of BLOCKS) {
    const declarations = contents[block];
    if (isRecord(declarations)) {
      for (const path of Object.keys(declarations)) {
        paths.add(path);
      }
    }
  }
  return paths;
}

/** Orders a batch by path, so that appended keys read alphabetically rather than in call order. */
function sortByPath(declarations: readonly TaxonomyDeclaration[]): TaxonomyDeclaration[] {
  return declarations.toSorted((a, b) => {
    if (a.path === b.path) return 0;
    return a.path < b.path ? -1 : 1;
  });
}

// endregion | Helpers
