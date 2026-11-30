import type { AgentLogicConfig } from '../schema/agent-logic-schema.ts';
import { dropPromptLogicSuffix, isPromptLogicFileName, PROMPT_LOGIC_SUFFIX } from '../schema/prompt-logic-file-name.ts';
import { matchFenceOpener } from '../source/fence.ts';
import {
  blankComments,
  findFenceClose,
  HEADING,
  type Line,
  skipFrontMatter,
  splitLines,
} from '../source/prompt-lines.ts';
import { dropLastExtension, sanitizeStoredBase } from './stored-base.ts';

/** Returns the names of the files under which a document named `name` is stored. */
export function buildDocumentFileNames(name: string): DocumentFileNames {
  return { prompt: `${name}${PROMPT_FILE_SUFFIX}`, visualization: `${name}${PROMPT_LOGIC_SUFFIX}` };
}

/**
 * Returns the name that a document is proposed under: for a prompt, its front matter's `name`, else its first Markdown
 * heading outside a code fence, else its file's base; for a prompt-logic file, its file's base, else its config's `id`.
 * A source that is absent, or that sanitizes to nothing, gives way to the next, and the last resort is `prompt`.
 */
export function deriveDocumentName(input: DocumentInput): DerivedName {
  for (const { source, value } of listNameCandidates(input)) {
    const name = value === undefined ? '' : cleanName(value);
    if (name !== '') return { name, source };
  }
  return { name: FALLBACK_NAME, source: 'fallback' };
}

/** The name that a document takes, and the source from which `deriveDocumentName` took it. */
export interface DerivedName {
  name: string;
  source: DocumentNameSource;
}

/** A document's file names: its prompt and its visualization. */
export interface DocumentFileNames {
  prompt: string;
  visualization: string;
}

/** What a document's name is derived from: a prompt's text, or a prompt-logic file's config, each with its file name. */
export type DocumentInput =
  | { kind: 'prompt'; text: string; fileName?: string | undefined }
  | { kind: 'prompt-logic'; config: AgentLogicConfig; fileName?: string | undefined };

export type DocumentNameSource = 'config-id' | 'fallback' | 'file-name' | 'front-matter' | 'heading';

/**
 * Reports whether a stored file belongs to a document named `name`: its prompt, or its visualization under either
 * suffix.
 */
export function isDocumentNameInUse(name: string, entries: ReadonlyArray<{ name: string }>): boolean {
  return entries.some((entry) => isDocumentFile(name, entry.name));
}

/**
 * The longest document name, in characters. A document's longest file name, `<name>.prompt-logic.json`, then fits
 * within `MAX_NAME_LENGTH`, the longest file name that a conversion's start request accepts.
 */
export const MAX_DOCUMENT_NAME_LENGTH = 80;

/** The suffix of a document's prompt file. */
export const PROMPT_FILE_SUFFIX = '.md';

/** A typed name as the store takes it: `empty` when nothing but whitespace was typed. */
export type SanitizedName = { kind: 'empty' } | { kind: 'valid'; name: string; isChanged: boolean };

/**
 * Returns a typed name as the store takes it: trimmed, with each run of characters that a stored name does not take
 * replaced by `-`, without leading dots and dashes, and cut to `MAX_DOCUMENT_NAME_LENGTH`. A name of which none of its
 * characters remains becomes `prompt`. `isChanged` reports whether the result differs from the trimmed name.
 */
export function sanitizeDocumentName(typed: string): SanitizedName {
  const trimmed = typed.trim();
  if (trimmed === '') return { kind: 'empty' };
  const name = cleanName(trimmed) || FALLBACK_NAME;
  return { kind: 'valid', name, isChanged: name !== trimmed };
}

// region | Helpers
/** The name of a document none of whose sources yields one. */
const FALLBACK_NAME = 'prompt';

const FRONT_MATTER_NAME = /^name:(.*)$/;

const QUOTED_SCALAR = /^(["'])(.*?)\1(?:\s+#.*)?$/;

/**
 * Returns the name as the store takes it, or an empty string when none of its characters remains. A name cut to the
 * maximum also loses trailing dots and dashes, so that the cut does not leave a separator at its end.
 */
function cleanName(value: string): string {
  const sanitized = sanitizeStoredBase(value.trim(), '');
  if (sanitized.length <= MAX_DOCUMENT_NAME_LENGTH) return sanitized;
  return sanitized.slice(0, MAX_DOCUMENT_NAME_LENGTH).replace(/[.-]+$/, '');
}

/** Returns the text of the prompt's first ATX heading outside a code fence, or `undefined` when it has none. */
function findFirstHeading(lines: Line[], from: number): string | undefined {
  for (let index = from; index < lines.length; index++) {
    const text = lines[index]?.text ?? '';
    if (matchFenceOpener(text) !== undefined) {
      index = findFenceClose(lines, index);
    } else if (HEADING.test(text)) {
      return text
        .replace(/^ {0,3}#{1,6}/, '')
        .replace(/\s#+\s*$/, '')
        .trim();
    }
  }
  return undefined;
}

/** Returns a file name without a prompt-logic suffix, or else without its last extension. */
function findVisualizationBase(fileName: string): string {
  const base = dropPromptLogicSuffix(fileName);
  return base === fileName ? dropLastExtension(fileName) : base;
}

/** Reports whether the file name is the prompt or a visualization of the document named `name`. */
function isDocumentFile(name: string, fileName: string): boolean {
  if (fileName === `${name}${PROMPT_FILE_SUFFIX}`) return true;
  return isPromptLogicFileName(fileName) && dropPromptLogicSuffix(fileName) === name;
}

/** Returns the sources of a document's name, in the order in which they are tried. */
function listNameCandidates(input: DocumentInput): Array<{ source: DocumentNameSource; value: string | undefined }> {
  if (input.kind === 'prompt-logic') {
    return [
      { source: 'file-name', value: input.fileName === undefined ? undefined : findVisualizationBase(input.fileName) },
      { source: 'config-id', value: dropPromptLogicSuffix(input.config.id) },
    ];
  }
  const lines = splitLines(blankComments(input.text));
  return [
    { source: 'front-matter', value: readFrontMatterName(lines) },
    { source: 'heading', value: findFirstHeading(lines, skipFrontMatter(lines)) },
    { source: 'file-name', value: input.fileName === undefined ? undefined : dropLastExtension(input.fileName) },
  ];
}

/** Returns the value of the front matter's top-level `name:` line, without quotes or a trailing comment. */
function readFrontMatterName(lines: Line[]): string | undefined {
  const end = skipFrontMatter(lines);
  if (end === 0) return undefined;
  const frontMatter = lines.slice(1, end - 1);
  for (const { text } of frontMatter) {
    const raw = FRONT_MATTER_NAME.exec(text)?.[1]?.trim();
    if (raw === undefined) continue;
    const quoted = QUOTED_SCALAR.exec(raw);
    return quoted === null ? raw.replace(/(?:^|\s+)#.*$/, '').trim() : quoted[2];
  }
  return undefined;
}
// endregion | Helpers
