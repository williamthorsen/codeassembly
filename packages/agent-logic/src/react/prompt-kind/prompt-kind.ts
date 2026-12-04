import { PROMPT_FILE_SUFFIX } from '../../documents/document-name.ts';
import type { OtherDocument, OtherKindHandlers } from '../hooks/document-types.ts';
import type { StoredFileKind } from '../visualizations/visualization-rows.ts';

/**
 * A stored prompt that has not been converted, opened as a document of its own kind.
 *
 * @stage proposed
 * @experimental
 */
export interface PromptDocument extends OtherDocument {
  kind: 'prompt';
  /** The stored file's name without `.md`. */
  name: string;
  text: string;
}

/**
 * Opens a stored prompt through `useDocumentState`'s `otherKind`. It is defined once, so its identity holds across
 * renders.
 *
 * @stage proposed
 * @experimental
 */
export const PROMPT_KIND: OtherKindHandlers<PromptDocument> = {
  read: (fileName, text, key) => (isPromptFileName(fileName) ? buildPromptDocument(fileName, text, key) : undefined),
  describe: (document) => `Opened the prompt ${document.fileName}.`,
};

/**
 * Returns the document of a stored prompt.
 *
 * @stage proposed
 * @experimental
 */
export function buildPromptDocument(fileName: string, text: string, key: number): PromptDocument {
  return { kind: 'prompt', key, name: readPromptKind(fileName)?.name ?? fileName, fileName, text };
}

/**
 * Reports whether the name ends in `.md` after a non-empty base.
 *
 * @stage proposed
 * @experimental
 */
export function isPromptFileName(fileName: string): boolean {
  return fileName.length > PROMPT_FILE_SUFFIX.length && fileName.endsWith(PROMPT_FILE_SUFFIX);
}

/**
 * Returns a stored prompt's kind and its name without `.md`, or `undefined` for a file that is not a prompt; it is the
 * `readKind` of `buildVisualizationRows`.
 *
 * @stage proposed
 * @experimental
 */
export function readPromptKind(fileName: string): StoredFileKind<'prompt'> | undefined {
  if (!isPromptFileName(fileName)) return undefined;
  return { kind: 'prompt', name: fileName.slice(0, -PROMPT_FILE_SUFFIX.length) };
}
