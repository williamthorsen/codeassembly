import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { chainError } from '@williamthorsen/toolbelt.errors/candidate';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

import { isMissingFile } from './type-guards.ts';

/** The file in which a content root declares its format, at the root's top level. */
export const CONTENT_MANIFEST_FILENAME = 'codeassembly-content.yaml';

/**
 * The format that first supports the optional invocation-token form. A root containing one under a lower format
 * deploys wrongly on a tool that implements only that lower contract: The token matches nothing, so its literal text is
 * deployed into the body.
 */
export const OPTIONAL_TOKEN_CONTENT_FORMAT = 2;

/**
 * The format that first supports the computed `'@unclaimed'` members token. A tool implementing only a lower contract
 * fails to resolve a collection that names it.
 */
export const UNCLAIMED_MEMBERS_CONTENT_FORMAT = 3;

/**
 * The format that first supports the delegate-slot directive. A tool implementing only a lower contract does not
 * recognize the directive and deploys it as a stray comment.
 */
export const DELEGATE_SLOT_CONTENT_FORMAT = 4;

/**
 * The content formats that this tool can deploy. A root declaring anything else is refused, because it was authored
 * against a contract that this tool does not implement.
 */
export const SUPPORTED_CONTENT_FORMATS: ReadonlyArray<number> = [1, 2, 3, 4];

/**
 * The format that a root without a manifest is treated as declaring: the contract that predates the manifest itself.
 */
const DEFAULT_CONTENT_FORMAT = 1;

/**
 * The rejection reported for every unusable `format`, whichever branch failed: a missing key, a non-integer, or one
 * below 1.
 */
const FORMAT_ERROR = 'format must be a positive integer';

/**
 * The rejection reported for a `support:` entry that is not a non-empty path inside the root's `skills/`.
 */
const SUPPORT_PATH_ERROR = 'support entries must be non-empty paths relative to skills/, without leaving it';

/**
 * The manifest keys that this tool reads. `.loose()` so that an unknown key passes through: A later tool can add one
 * without an older tool rejecting a file that it would otherwise accept, which the `format` gate below exists to
 * decide instead. `format` is required, because a manifest that exists states the contract against which it was
 * authored; the absence of the whole file, not of the key, means format 1.
 *
 * `support:` lists the support files that the root's code reads at runtime, which no citation in a deployed body
 * names. An older tool ignores the key and delivers every support file, so declaring it does not need a format of its
 * own.
 */
const ContentRootManifestSchema = z
  .object({
    format: z.int({ error: FORMAT_ERROR }).min(1, FORMAT_ERROR),
    support: z
      .array(
        z
          .string({ error: SUPPORT_PATH_ERROR })
          .transform((entry) => path.posix.normalize(entry))
          .refine(isWithinSkills, SUPPORT_PATH_ERROR),
        { error: SUPPORT_PATH_ERROR },
      )
      .optional(),
  })
  .loose();

/** What disqualifies a content root: which condition holds, and the phrase describing it. */
export interface ContentFormatProblem {
  readonly kind: 'malformed' | 'unsupported';
  readonly detail: string;
}

/** The parsed manifest of a content root. */
export interface ContentRootManifest {
  readonly format: number;
  /** The support files that the root's code reads at runtime, as normalized paths relative to its `skills/`. */
  readonly support: ReadonlyArray<string>;
}

/** A content root checked by the format gate: its directory, and the source name to attribute a failure to. */
export interface ContentRootRef {
  readonly dir: string;
  readonly name: string;
}

/**
 * Throws when any of `roots` declares a content format that this tool does not support, or contains a manifest that it
 * cannot read, so a mismatch fails a run before any file is written rather than appearing as an unfilled hook or a
 * dead token. Every offending root is reported together, and a declaration with two of them takes one fix rather than
 * two runs; the two conditions are reported separately, because a manifest that will not parse does not have a declared
 * version to compare and a reader fixing one is not helped by the other.
 */
export async function assertSupportedContentFormats(roots: ReadonlyArray<ContentRootRef>): Promise<void> {
  const problems: Array<{ root: ContentRootRef; problem: ContentFormatProblem }> = [];
  for (const root of roots) {
    const problem = await findContentFormatProblem(root.dir);
    if (problem !== undefined) {
      problems.push({ root, problem });
    }
  }

  const malformed = problems.filter((entry) => entry.problem.kind === 'malformed');
  if (malformed.length > 0) {
    throw new Error(`Unreadable content manifest(s): ${describeProblems(malformed)}.`);
  }

  const unsupported = problems.filter((entry) => entry.problem.kind === 'unsupported');
  if (unsupported.length > 0) {
    throw new Error(
      `Unsupported content format(s): ${describeProblems(unsupported)}. This codeassembly supports ` +
        `${describeSupportedFormats()}. Upgrade codeassembly to a version that supports the declared format.`,
    );
  }
}

/**
 * Renders the supported formats for a message, so every caller names them the same way. The noun agrees with the count
 * and the last element joins with "and", because this sentence is the whole remedy that a producer gets when a root
 * is refused.
 */
export function describeSupportedFormats(): string {
  const formats = SUPPORTED_CONTENT_FORMATS.map(String);
  return `content format${formats.length === 1 ? '' : 's'} ${joinAsProse(formats)}`;
}

/**
 * Reports what disqualifies the content root at `dir` -- an unreadable manifest, or a format outside the supported
 * set -- or `undefined` when it is deployable. Returned rather than thrown so that a caller that reports findings
 * instead of failing (`validate`) shares one classification with the callers that fail.
 */
export async function findContentFormatProblem(dir: string): Promise<ContentFormatProblem | undefined> {
  let manifest: ContentRootManifest;
  try {
    manifest = await readContentRootManifest(dir);
  } catch (error: unknown) {
    return { kind: 'malformed', detail: describeError(error) };
  }

  if (SUPPORTED_CONTENT_FORMATS.includes(manifest.format)) {
    return undefined;
  }
  return { kind: 'unsupported', detail: `declares content format ${manifest.format}` };
}

/**
 * Reads the manifest of the content root at `dir`, resolving an absent one to the default format, and throwing when
 * one is present but cannot be read. Absence is the not-yet state in which every producer starts, whereas a manifest
 * that exists and will not parse is a defect wherever it is found.
 */
export async function readContentRootManifest(dir: string): Promise<ContentRootManifest> {
  const manifestPath = path.join(dir, CONTENT_MANIFEST_FILENAME);
  const raw = await readFileIfPresent(manifestPath);
  if (raw === undefined) {
    return { format: DEFAULT_CONTENT_FORMAT, support: [] };
  }

  let parsed: unknown;
  try {
    parsed = parseYaml(raw);
  } catch (error: unknown) {
    throw chainError(`Invalid ${manifestPath}: malformed YAML`, error);
  }

  const result = ContentRootManifestSchema.safeParse(parsed ?? {});
  if (!result.success) {
    const detail = result.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid ${manifestPath}: ${detail}`);
  }
  return { format: result.data.format, support: result.data.support ?? [] };
}

// region | Helpers

/** Renders one root's problem as `"name" (dir): detail`. */
function describeProblem(root: ContentRootRef, problem: ContentFormatProblem): string {
  return `"${root.name}" (${root.dir}): ${problem.detail}`;
}

/** Joins one kind's problems into the clause in which its error message reports them. */
function describeProblems(entries: ReadonlyArray<{ root: ContentRootRef; problem: ContentFormatProblem }>): string {
  return entries.map((entry) => describeProblem(entry.root, entry.problem)).join('; ');
}

/** Joins items as a reader says them: `a`, `a and b`, or `a, b, and c`. */
function joinAsProse(items: ReadonlyArray<string>): string {
  if (items.length < 3) {
    return items.join(' and ');
  }
  return `${items.slice(0, -1).join(', ')}, and ${items.at(-1)}`;
}

/** Reports whether a normalized `support:` entry names a path beneath `skills/` rather than it or anything outside. */
function isWithinSkills(entry: string): boolean {
  return entry !== '' && entry !== '.' && !path.posix.isAbsolute(entry) && entry !== '..' && !entry.startsWith('../');
}

/**
 * Reads `filePath`, resolving to `undefined` when it is absent. Any other failure -- e.g. `EACCES` on an unreadable
 * manifest -- rethrows, so a permission problem is reported instead of reading as a bare absence and passing the
 * root as format 1.
 */
async function readFileIfPresent(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error: unknown) {
    if (isMissingFile(error)) {
      return undefined;
    }
    throw error;
  }
}

// endregion | Helpers
