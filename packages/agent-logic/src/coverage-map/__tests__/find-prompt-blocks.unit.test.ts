import { describe, expect, it } from 'vitest';

import { findPromptBlocks } from '../find-prompt-blocks.ts';

describe(findPromptBlocks, () => {
  it('cuts paragraphs at blank lines and keeps a wrapped line in its paragraph', () => {
    const prompt = 'Greet the user\nwarmly.\n\nThen ask for the order.';

    expect(blockTexts(prompt)).toStrictEqual(['Greet the user\nwarmly.', 'Then ask for the order.']);
  });

  it('makes each list item a block, a nested item included, and keeps its continuation lines', () => {
    const prompt = [
      'Steps:',
      '- Look up the order',
      '  in the store.',
      '  - Check the date.',
      '1. Refund it.',
      '',
      '   Then confirm the refund.',
    ].join('\n');

    expect(blockTexts(prompt)).toStrictEqual([
      'Steps:',
      '- Look up the order\n  in the store.',
      '- Check the date.',
      '1. Refund it.\n\n   Then confirm the refund.',
    ]);
  });

  it('starts a paragraph after a list item when the line after a blank is not indented', () => {
    expect(blockTexts('- Look up the order.\n\nAsk again.')).toStrictEqual(['- Look up the order.', 'Ask again.']);
  });

  it('makes each table body row a block and skips the header and separator rows', () => {
    const prompt = '| Marker | When |\n| --- | --- |\n| ■■■ | strongly |\n| ■■□ | default |';

    expect(blockTexts(prompt)).toStrictEqual(['| ■■■ | strongly |', '| ■■□ | default |']);
  });

  it('makes each body row of a table without leading pipes a block and skips its header and separator rows', () => {
    const prompt = 'Field | Meaning\n--- | ---\na | one\nb | two';

    expect(blockTexts(prompt)).toStrictEqual(['a | one', 'b | two']);
  });

  it('ends a table without leading pipes at a line without a pipe, which opens a paragraph', () => {
    const prompt = 'Field | Meaning\n--- | ---\na | one\nThen ask again\nand wait.';

    expect(blockTexts(prompt)).toStrictEqual(['a | one', 'Then ask again\nand wait.']);
  });

  it('keeps a paragraph line that contains a pipe as text when a separator row does not follow it', () => {
    const prompt = 'Pick a | b\nor c | d.\n\nThen go on.';

    expect(blockTexts(prompt)).toStrictEqual(['Pick a | b\nor c | d.', 'Then go on.']);
  });

  it('makes a fenced block one block, blank lines and headings inside it included', () => {
    const prompt = 'Run the script.\n\n```shell\n# not a heading\n\npnpm run convert\n```\n\nDone.';

    expect(blockTexts(prompt)).toStrictEqual([
      'Run the script.',
      '```shell\n# not a heading\n\npnpm run convert\n```',
      'Done.',
    ]);
  });

  it('makes a fence nested under a list item one block that ends at its indented closing line', () => {
    const prompt = [
      '- Look up the order.',
      '  - Run the script:',
      '',
      '      ```shell',
      '      pnpm run convert',
      '',
      '      pnpm run check',
      '      ```',
      '',
      'Done.',
    ].join('\n');

    expect(blockTexts(prompt)).toStrictEqual([
      '- Look up the order.',
      '- Run the script:',
      '```shell\n      pnpm run convert\n\n      pnpm run check\n      ```',
      'Done.',
    ]);
  });

  it('does not open a fence at a line whose backtick run is an inline code span', () => {
    const prompt = '```js``` is a span.\n\nThen ask.\n\n- Refund it.';

    expect(blockTexts(prompt)).toStrictEqual(['```js``` is a span.', 'Then ask.', '- Refund it.']);
  });

  it('finds the same blocks in a prompt with CRLF line endings, front matter and fences included', () => {
    const prompt =
      '---\r\nname: refund\r\n---\r\nRun the script.\r\n\r\n```shell\r\n\r\npnpm run convert\r\n```\r\n\r\nDone.';

    expect(blockTexts(prompt)).toStrictEqual(['Run the script.', '```shell\r\n\r\npnpm run convert\r\n```', 'Done.']);
  });

  it('joins a one-line lead-in that ends with a colon to the fenced block after it', () => {
    const prompt = 'Example:\n\n```\nplan\n```\n\nRun it:\nthen wait.\n\n```\ndone\n```';

    expect(blockTexts(prompt)).toStrictEqual(['Example:\n\n```\nplan\n```', 'Run it:\nthen wait.', '```\ndone\n```']);
  });

  it('makes consecutive blockquote lines one block', () => {
    expect(blockTexts('> Quoted\n> rule.\n\nAfter.')).toStrictEqual(['> Quoted\n> rule.', 'After.']);
  });

  it('skips headings, thematic breaks, lone tags, front matter, and HTML comments', () => {
    const prompt = [
      '---',
      'name: refund',
      '---',
      '# Refunds',
      '<!-- generated -->',
      '<HARD-GATE>',
      'Never refund twice.',
      '</HARD-GATE>',
      '',
      '***',
      '<!--',
      'Not logic.',
      '-->',
    ].join('\n');

    expect(blockTexts(prompt)).toStrictEqual(['Never refund twice.']);
  });

  it('numbers each block by its first line', () => {
    expect(findPromptBlocks('# Title\n\nFirst.\n\n- Second.').map(({ line }) => line)).toStrictEqual([3, 5]);
  });
});

// region | Helpers
/** Returns the text of each block of the prompt. */
function blockTexts(prompt: string): string[] {
  return findPromptBlocks(prompt).map(({ start, end }) => prompt.slice(start, end));
}
// endregion | Helpers
