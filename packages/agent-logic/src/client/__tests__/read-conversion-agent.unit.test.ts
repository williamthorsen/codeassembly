// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';

import { CONVERSION_AGENT_META_NAME } from '../../conversion-protocol/conversion-agent.ts';
import { readConversionAgent } from '../read-conversion-agent.ts';

describe(readConversionAgent, () => {
  afterEach(() => {
    document.head.replaceChildren();
  });

  it('returns the name that the meta element states', () => {
    addMeta('Claude Code');

    expect(readConversionAgent()).toBe('Claude Code');
  });

  it('returns undefined when the page does not contain the meta element', () => {
    expect(readConversionAgent()).toBeUndefined();
  });

  it('returns undefined when the meta element is empty', () => {
    addMeta('');

    expect(readConversionAgent()).toBeUndefined();
  });
});

// region | Helpers
/** Adds the agent's meta element to the document's head. */
function addMeta(content: string): void {
  const meta = document.createElement('meta');
  meta.name = CONVERSION_AGENT_META_NAME;
  meta.content = content;
  document.head.append(meta);
}
// endregion | Helpers
