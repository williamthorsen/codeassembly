import { format } from 'prettier';
import { describe, expect, it } from 'vitest';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { assignPaths } from '../assign-paths.ts';
import { inventoryStore } from '../inventory.ts';
import { buildLinkContext, type LinkContext, rewriteRecordBody, rewriteSidecarBody } from '../rewrite-links.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';

const OTHER = 'other--01KDVDNA000000000000000004';
const TARGET = 'target-note--01KDVDNA000000000000000002';
const FROM = 'content/assertions/Target note.md';
const OBSERVATION = 'content/events/01M8RGR080DGXHVM439037BC3H.md';

const EVENT = [
  '---',
  'recordType: event',
  'id: 01M8RGR080DGXHVM439037BC3H',
  'captured-at: 2026-12-01T10:00:00Z',
  'cwd: ~/repos/example',
  'summary: The formatter reflowed a table',
  '---',
  '',
].join('\n');

const context = await buildContext();

describe(rewriteRecordBody, () => {
  it.each([
    ['[[Other]]', `[[${OTHER}|Other]]`],
    ['[[Other|see this]]', `[[${OTHER}|see this]]`],
    ['[[Other#Usage]]', `[[${OTHER}#Usage|Other > Usage]]`],
    ['[[Other#Usage|usage]]', `[[${OTHER}#Usage|usage]]`],
    ['[[Other\\|see this]]', `[[${OTHER}|see this]]`],
    ['[[Other#Usage\\|usage]]', `[[${OTHER}#Usage|usage]]`],
    ['[[sub/Other.md]]', `[[${OTHER}|Other]]`],
    ['![[Other]]', `![[${OTHER}|Other]]`],
    ['[the other](sub/Other.md)', `[[${OTHER}|the other]]`],
    ['[the other](<./sub/Other.md>)', `[[${OTHER}|the other]]`],
    ['[usage](sub/Other.md#usage)', `[[${OTHER}#Usage|usage]]`],
    ['[steps](sub/Other.md#next-steps)', `[[${OTHER}#Next steps|steps]]`],
    ['[](sub/Other.md#next-steps)', `[[${OTHER}#Next steps|Other > Next steps]]`],
    ['[itself](Target%20note.md)', `[[${TARGET}|itself]]`],
    ['[](sub/Other.md)', `[[${OTHER}|Other]]`],
  ])('rewrites the link %s to a record', (link, expected) => {
    expect(rewrite(`See ${link}.`)).toStrictEqual({ body: `See ${expected}.`, refusals: [] });
  });

  it.each([
    ['[[Idea]]', '[Idea](../_triage/Idea.md)'],
    ['[[Idea|an idea]]', '[an idea](../_triage/Idea.md)'],
    ['[[Idea\\|an idea]]', '[an idea](../_triage/Idea.md)'],
    ['[[Idea#Next steps]]', '[Idea > Next steps](../_triage/Idea.md#next-steps)'],
  ])('rewrites the wikilink %s to a file that is not a record as a relative Markdown link', (link, expected) => {
    expect(rewrite(`See ${link}.`)).toStrictEqual({ body: `See ${expected}.`, refusals: [] });
  });

  it.each([
    '![[diagram.png]]',
    '![[Idea]]',
    '[idea](../_triage/Idea.md)',
    '![diagram](../_triage/diagram.png)',
    '[site](https://example.com/a.md)',
    '[section](#section)',
    '`[[Other]]`',
    '```bash\n[[ -z "$x" ]]\n```',
  ])('leaves %s as written', (text) => {
    expect(rewrite(text)).toStrictEqual({ body: text, refusals: [] });
  });

  it("escapes the label separator of a link in the issue's table row and keeps the row's cell count", () => {
    const body = table('| Homebrew (`brew install`) | Installs packages (see [[Other]]) |');

    const { body: converted } = rewrite(body);

    expect(converted).toBe(table(`| Homebrew (\`brew install\`) | Installs packages (see [[${OTHER}\\|Other]]) |`));
    expect(countCells(converted)).toStrictEqual(countCells(body));
  });

  it("keeps the link and the cell count through Prettier's repair of the converted table", async () => {
    const { body: converted } = rewrite(table('| Homebrew (`brew install`) | Installs packages (see [[Other]]) |'));

    const formatted = await format(converted, { parser: 'markdown' });

    expect(formatted).toContain(`[[${OTHER}\\|Other]]`);
    expect(countCells(formatted.trimEnd())).toStrictEqual(countCells(converted));
  });

  it.each([
    ['[[Other|see this]]', `[[${OTHER}\\|see this]]`],
    ['[[Other\\|see this]]', `[[${OTHER}\\|see this]]`],
    ['[[Other#Usage]]', `[[${OTHER}#Usage\\|Other > Usage]]`],
    ['![[Other]]', `![[${OTHER}\\|Other]]`],
    ['[the other](sub/Other.md)', `[[${OTHER}\\|the other]]`],
    ['[[Idea]]', '[Idea](../_triage/Idea.md)'],
  ])('writes the link %s in a table cell as %s', (link, expected) => {
    expect(rewrite(table(`| x | ${link} |`)).body).toBe(table(`| x | ${expected} |`));
  });

  it('escapes a link in a table without outer pipes, and one in a blockquote', () => {
    const body = ['a | b', '--- | ---', 'x | [[Other]]', '', '> | a | b |', '> | - | - |', '> | x | [[Other]] |'].join(
      '\n',
    );

    expect(rewrite(body).body).toBe(
      [
        'a | b',
        '--- | ---',
        `x | [[${OTHER}\\|Other]]`,
        '',
        '> | a | b |',
        '> | - | - |',
        `> | x | [[${OTHER}\\|Other]] |`,
      ].join('\n'),
    );
  });

  it.each([
    ['a list item', '- See [[Other\\|see this]].'],
    ['a line containing a pipe without a delimiter row', 'a | [[Other|see this]]'],
    ['the line after a blank line that ends a table', `${table('| x | y |')}\n\n[[Other|see this]]`],
  ])('writes a bare separator in %s', (_case, body) => {
    expect(rewrite(body).body).toContain(`[[${OTHER}|see this]]`);
  });

  it('recomputes a relative link to a file that is not a record from an observation, whose folder is renamed', () => {
    const result = rewriteRecordBody('[[Idea]] and [idea](../_triage/Idea.md)', OBSERVATION, context);

    expect(result).toStrictEqual({ body: '[Idea](../_triage/Idea.md) and [idea](../_triage/Idea.md)', refusals: [] });
  });

  it('refuses each link to another store, to an unknown anchor, or to more than one file or none', () => {
    const { refusals } = rewrite(
      '[[Missing]], [[Dup]], [[fde:Note]], [x](nope.md), [y](sub/Other.md#later), and [[Other]]',
    );

    expect(refusals).toStrictEqual([
      { path: FROM, reason: 'the link [[Missing]] does not resolve to a file' },
      { path: FROM, reason: 'the link [[Dup]] resolves to 2 files' },
      { path: FROM, reason: 'the link [[fde:Note]] names the store fde' },
      { path: FROM, reason: 'the link [x](nope.md) does not resolve to a file of the store' },
      {
        path: FROM,
        reason: 'the link [y](sub/Other.md#later) names an anchor that does not match any heading of its record',
      },
    ]);
  });
});

describe(rewriteSidecarBody, () => {
  it('rewrites only the links to records', () => {
    const body = [
      '[[Target note]] and [t](../assertions/Target%20note.md)',
      '[s](../assertions/sub/Other.md#next-steps) and [l](../assertions/sub/Other.md#later)',
      '[[Missing]], [[Dup]], [[fde:Note]], ![[image.png]], and [i](Idea.md)',
    ].join('\n');

    expect(rewriteSidecarBody(body, 'content/_triage/Idea.md', context)).toBe(
      [
        `[[${TARGET}|Target note]] and [[${TARGET}|t]]`,
        `[[${OTHER}#Next steps|s]] and [[${OTHER}#later|l]]`,
        '[[Missing]], [[Dup]], [[fde:Note]], ![[image.png]], and [i](Idea.md)',
      ].join('\n'),
    );
  });

  it('escapes the label separator of a link to a record in a table', () => {
    const body = table('| [[Target note]] | [t](../assertions/Target%20note.md) |');

    expect(rewriteSidecarBody(body, 'content/_triage/Idea.md', context)).toBe(
      table(`| [[${TARGET}\\|Target note]] | [[${TARGET}\\|t]] |`),
    );
  });
});

// region | Helpers

/** Builds a legacy assertion file created on 2026-01-01. */
function assertion(title: string): string {
  return [
    '---',
    'recordType: assertion',
    `title: ${title}`,
    'created: 2026-01-01',
    'updated: 2026-01-01',
    'tags: []',
    '---',
    '',
  ].join('\n');
}

/** Counts the cells of each line of a body, splitting at every `|` that is not escaped. */
function countCells(body: string): number[] {
  return body.split('\n').map((line) => line.split(/(?<!\\)\|/).length);
}

/** Builds the link context of a store held in memory, with a sequential minter. */
async function buildContext(): Promise<LinkContext> {
  const { inventory } = await inventoryStore(
    createMemoryFileSource('/store', {
      '.kb/config.yaml': 'scope: Records for the link tests.\n',
      'content/assertions/Dup.md': assertion('Dup'),
      'content/assertions/sub/Dup.md': assertion('Dup'),
      'content/assertions/sub/Other.md': `${assertion('Other')}## Usage\n\nRun it.\n\n## Next steps\n\nShip it.\n`,
      [FROM]: assertion('Target note'),
      [OBSERVATION]: EVENT,
      'content/_triage/Idea.md': 'An idea.\n',
      'content/_triage/diagram.png': 'binary',
    }),
  );
  return buildLinkContext(inventory, assignPaths(inventory, createSequentialMinter()).assignment);
}

/** Rewrites a body of the assertion at {@link FROM}. */
function rewrite(body: string): ReturnType<typeof rewriteRecordBody> {
  return rewriteRecordBody(body, FROM, context);
}

/** Builds a two-column table with the header `| a | b |` above `row`. */
function table(row: string): string {
  return ['| a | b |', '| - | - |', row].join('\n');
}

// endregion | Helpers
