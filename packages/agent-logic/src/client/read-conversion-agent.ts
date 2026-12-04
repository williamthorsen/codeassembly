import { CONVERSION_AGENT_META_NAME } from '../conversion-protocol/conversion-agent.ts';

/**
 * Returns the name of the agent on which the dev server converts, or `undefined` when the page does not name one, as
 * when the dev server does not serve conversions.
 *
 * @stage proposed
 * @experimental
 */
export function readConversionAgent(root: ParentNode = globalThis.document): string | undefined {
  const content = root.querySelector(`meta[name="${CSS.escape(CONVERSION_AGENT_META_NAME)}"]`)?.getAttribute('content');
  return content === null || content === undefined || content === '' ? undefined : content;
}
