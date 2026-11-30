import { describe, expect, it } from 'vitest';

import { MAX_NAME_LENGTH } from '../../conversion-protocol/conversion-schemas.ts';
import { PROMPT_LOGIC_SUFFIX } from '../../schema/prompt-logic-file-name.ts';
import { buildMinimalConfig } from '../../test-utils/minimal-config.ts';
import {
  buildDocumentFileNames,
  deriveDocumentName,
  isDocumentNameInUse,
  MAX_DOCUMENT_NAME_LENGTH,
  sanitizeDocumentName,
} from '../document-name.ts';

const CONFIG = buildMinimalConfig();

describe(buildDocumentFileNames, () => {
  it('names the prompt and the visualization', () => {
    expect(buildDocumentFileNames('greeting')).toStrictEqual({
      prompt: 'greeting.md',
      visualization: 'greeting.prompt-logic.json',
    });
  });
});

describe(deriveDocumentName, () => {
  describe('for a prompt', () => {
    it.each([
      ['name: support agent', 'support-agent'],
      ['name: "a: b # c"', 'a-b-c'],
      ["name: 'quoted' # comment", 'quoted'],
      ['name: plain # comment', 'plain'],
    ])('takes the front matter line %j as %j', (line, expected) => {
      const text = `---\ntitle: other\n${line}\n---\n# Heading\n`;
      expect(deriveDocumentName({ kind: 'prompt', text })).toStrictEqual({ name: expected, source: 'front-matter' });
    });

    it('falls through to the heading when the front matter does not name the prompt', () => {
      const text = '---\ntitle: other\n---\n## Support agent ##\n';
      expect(deriveDocumentName({ kind: 'prompt', text })).toStrictEqual({ name: 'Support-agent', source: 'heading' });
    });

    it('falls through to the heading when the front matter’s name is empty', () => {
      const text = '---\nname:\n---\n# Agent\n';
      expect(deriveDocumentName({ kind: 'prompt', text })).toStrictEqual({ name: 'Agent', source: 'heading' });
    });

    it('skips a heading inside a code fence or an HTML comment', () => {
      const text = '```md\n# Fenced\n```\n<!--\n# Commented\n-->\n# Outside\n';
      expect(deriveDocumentName({ kind: 'prompt', text })).toStrictEqual({ name: 'Outside', source: 'heading' });
    });

    it('reads a front matter that is not closed as text', () => {
      const text = '---\nname: open\n# Heading\n';
      expect(deriveDocumentName({ kind: 'prompt', text })).toStrictEqual({ name: 'Heading', source: 'heading' });
    });

    it('falls through to the file’s base when the first heading has no text', () => {
      const text = '#\n# Later\n';
      expect(deriveDocumentName({ kind: 'prompt', text, fileName: 'agent.md' })).toStrictEqual({
        name: 'agent',
        source: 'file-name',
      });
    });

    it('falls back to `prompt` when no source yields a name', () => {
      expect(deriveDocumentName({ kind: 'prompt', text: '# …\n' })).toStrictEqual({
        name: 'prompt',
        source: 'fallback',
      });
    });
  });

  describe('for a prompt-logic file', () => {
    it.each([
      ['greeting.prompt-logic.json', 'greeting'],
      ['greeting.agent-logic.json', 'greeting'],
      ['chart.json', 'chart'],
    ])('takes the file %j as %j', (fileName, expected) => {
      expect(deriveDocumentName({ kind: 'prompt-logic', config: CONFIG, fileName })).toStrictEqual({
        name: expected,
        source: 'file-name',
      });
    });

    it('falls through to the config’s id without a file name, or one that sanitizes to nothing', () => {
      const config = { ...CONFIG, id: 'support.prompt-logic.json' };
      expect(deriveDocumentName({ kind: 'prompt-logic', config })).toStrictEqual({
        name: 'support',
        source: 'config-id',
      });
      expect(deriveDocumentName({ kind: 'prompt-logic', config, fileName: '.prompt-logic.json' })).toStrictEqual({
        name: 'support',
        source: 'config-id',
      });
    });
  });

  it('cuts a long name to the maximum without leaving a separator at its end', () => {
    const text = `# ${'a'.repeat(MAX_DOCUMENT_NAME_LENGTH - 1)} b\n`;
    expect(deriveDocumentName({ kind: 'prompt', text }).name).toBe('a'.repeat(MAX_DOCUMENT_NAME_LENGTH - 1));
  });
});

describe(isDocumentNameInUse, () => {
  it.each(['greeting.md', 'greeting.prompt-logic.json', 'greeting.agent-logic.json'])(
    'reports a document named `greeting` as in use when the store holds %j',
    (fileName) => {
      expect(isDocumentNameInUse('greeting', [{ name: 'other.md' }, { name: fileName }])).toBe(true);
    },
  );

  it('does not report a name that only another document’s files begin with', () => {
    expect(isDocumentNameInUse('greet', [{ name: 'greeting.md' }, { name: 'greet.txt' }])).toBe(false);
  });
});

describe(sanitizeDocumentName, () => {
  it('reports a name that is blank once trimmed as empty', () => {
    expect(sanitizeDocumentName('  ')).toStrictEqual({ kind: 'empty' });
  });

  it('does not count trimming as a change', () => {
    expect(sanitizeDocumentName('  agent ')).toStrictEqual({ kind: 'valid', name: 'agent', isChanged: false });
  });

  it('reports a name that sanitizing changes', () => {
    expect(sanitizeDocumentName('my agent')).toStrictEqual({ kind: 'valid', name: 'my-agent', isChanged: true });
  });

  it('falls back to `prompt` for a name of which none of its characters remains', () => {
    expect(sanitizeDocumentName('…')).toStrictEqual({ kind: 'valid', name: 'prompt', isChanged: true });
  });

  it('cuts a long name to the maximum', () => {
    const result = sanitizeDocumentName('a'.repeat(MAX_DOCUMENT_NAME_LENGTH + 5));
    expect(result).toStrictEqual({ kind: 'valid', name: 'a'.repeat(MAX_DOCUMENT_NAME_LENGTH), isChanged: true });
  });

  it('keeps the longest file name of a document within the conversion request’s limit', () => {
    expect(MAX_DOCUMENT_NAME_LENGTH + PROMPT_LOGIC_SUFFIX.length).toBeLessThanOrEqual(MAX_NAME_LENGTH);
  });
});
