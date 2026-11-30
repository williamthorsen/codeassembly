import { deriveDocumentName } from '../../documents/document-name.ts';
import type { AgentLogicConfig } from '../../schema/agent-logic-schema.ts';
import { PROMPT_LOGIC_SUFFIX } from '../../schema/prompt-logic-file-name.ts';
import type { InputOrigin } from './document-types.ts';

/**
 * Returns the name under which an upload is stored: the name that `deriveDocumentName` derives from a dropped or picked
 * file's name, else from the config's `id`, followed by `.prompt-logic.json`.
 */
export function buildStoredUploadName(origin: InputOrigin, config: AgentLogicConfig): string {
  const fileName = origin.kind === 'file' ? origin.fileName : undefined;
  const { name } = deriveDocumentName({ kind: 'prompt-logic', config, fileName });
  return `${name}${PROMPT_LOGIC_SUFFIX}`;
}

/** Returns the text that is stored for an upload: its parsed JSON, re-serialized without any Markdown code fence. */
export function buildStoredUploadText(value: unknown): string {
  return `${JSON.stringify(value, undefined, 2)}\n`;
}
