import { describe, expect, it } from 'vitest';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { assignPaths, mapContentPath } from '../assign-paths.ts';
import { inventoryStore } from '../inventory.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';

const CONFIG = 'scope: Records for the path tests.\n';
const DIGEST = 'sha256:ab5df10fa4b1a06d08b96a295088e9b0d4f83aa98d301313ff305d8b79b37cb5';

describe(assignPaths, () => {
  it('moves every file under content/ to records/, renaming events/ and each record file', async () => {
    const { assignment, refusals } = await assignMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/assertions/tooling/prettier/Prettier wraps prose.md': assertion('Prettier wraps prose', '2026-01-01'),
      'content/events/01M8RGR080DGXHVM439037BC3H.md': EVENT,
      'content/sources/source-ad730fed3ecfb32e23026a55.md': source({ title: 'Re: formatting' }),
      'content/sources/.gitattributes': '* -text\n',
      'content/_triage/Idea.md': 'An idea.\n',
      'content/_triage/diagram.png': 'binary',
    });

    expect(refusals).toStrictEqual([]);
    expect(Object.fromEntries(assignment.moves.map((move) => [move.from, move.to]))).toStrictEqual({
      'content/assertions/tooling/prettier/Prettier wraps prose.md':
        'records/assertions/tooling/prettier/prettier-wraps-prose--01KDVDNA000000000000000001.md',
      'content/events/01M8RGR080DGXHVM439037BC3H.md': 'records/observations/01M8RGR080DGXHVM439037BC3H.md',
      'content/sources/source-ad730fed3ecfb32e23026a55.md':
        'records/sources/re-formatting--01KDVDNA000000000000000002.md',
      'content/sources/.gitattributes': 'records/sources/.gitattributes',
      'content/_triage/Idea.md': 'records/_triage/Idea.md',
      'content/_triage/diagram.png': 'records/_triage/diagram.png',
    });
  });

  it('mints an id from the creation time of an assertion or a source, and keeps an observation id', async () => {
    const { assignment } = await assignMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/assertions/A.md': assertion('A', '2026-01-01T10:00:00Z'),
      'content/events/01M8RGR080DGXHVM439037BC3H.md': EVENT,
    });

    expect(assignment.records.get('content/assertions/A.md')).toMatchObject({
      id: '01KDWFZY800000000000000001',
      stem: 'a--01KDWFZY800000000000000001',
      title: 'A',
    });
    expect(assignment.records.get('content/events/01M8RGR080DGXHVM439037BC3H.md')).toMatchObject({
      id: '01M8RGR080DGXHVM439037BC3H',
      stem: '01M8RGR080DGXHVM439037BC3H',
      title: 'The formatter reflowed a table',
    });
  });

  it('takes the slug and label of a source without a title from its legacy basename', async () => {
    const { assignment } = await assignMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/sources/source-ad730fed3ecfb32e23026a55.md': source({}),
    });

    expect(assignment.records.get('content/sources/source-ad730fed3ecfb32e23026a55.md')).toMatchObject({
      stem: 'source-ad730fed3ecfb32e23026a55--01KDVDNA000000000000000001',
      title: 'source-ad730fed3ecfb32e23026a55',
    });
  });

  it('refuses a title without a slug and a move onto a file that the store contains', async () => {
    const { refusals } = await assignMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/assertions/Emoji.md': assertion('🎉', '2026-01-01'),
      'content/_triage/Idea.md': 'An idea.\n',
      'records/_triage/Idea.md': 'Another idea.\n',
    });

    expect(refusals).toStrictEqual([
      { path: 'content/assertions/Emoji.md', reason: 'the title "🎉" does not yield a slug' },
      { path: 'content/_triage/Idea.md', reason: 'the store already contains records/_triage/Idea.md' },
    ]);
  });
});

describe(mapContentPath, () => {
  it('renames only a leading events/ folder', () => {
    expect(mapContentPath('content/events/a.md')).toBe('records/observations/a.md');
    expect(mapContentPath('content/assertions/events/a.md')).toBe('records/assertions/events/a.md');
    expect(mapContentPath('content/eventsx/a.md')).toBe('records/eventsx/a.md');
  });
});

// region | Helpers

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

/** Inventories a store held in memory and assigns its paths with a sequential minter. */
async function assignMemoryStore(files: Record<string, string>): Promise<ReturnType<typeof assignPaths>> {
  const { inventory } = await inventoryStore(createMemoryFileSource('/store', files));
  return assignPaths(inventory, createSequentialMinter());
}

/** Builds a legacy assertion file. */
function assertion(title: string, created: string): string {
  return [
    '---',
    'recordType: assertion',
    `title: ${title}`,
    `created: ${created}`,
    `updated: ${created}`,
    'tags: []',
    '---',
    '',
  ].join('\n');
}

/** Builds a legacy source file dated 2026-01-01. */
function source(input: { title?: string }): string {
  return [
    '---',
    'recordType: source',
    'external-id: email:<abc@mail.example.com>',
    'date: 2026-01-01',
    'author: Jane Doe',
    'recipients: [John Doe]',
    ...(input.title === undefined ? [] : [`title: "${input.title}"`]),
    `digest: ${DIGEST}`,
    '---',
    '',
    'Dear all,',
  ].join('\n');
}

// endregion | Helpers
