import { describe, expect, it } from 'vitest';

import { readNoteContent } from '../../note-io/read-note.ts';
import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { assignPaths } from '../assign-paths.ts';
import { convertRecords } from '../convert-records.ts';
import { inventoryStore } from '../inventory.ts';
import { buildLinkContext } from '../rewrite-links.ts';
import { createSequentialMinter } from '../test-utils/create-sequential-minter.ts';

const DIGEST = 'sha256:ab5df10fa4b1a06d08b96a295088e9b0d4f83aa98d301313ff305d8b79b37cb5';
const OBSERVATION_ID = '01M8RGR080DGXHVM439037BC3H';

describe(convertRecords, () => {
  it("renames an assertion's fields, keeps a calendar date, and keeps every other field", async () => {
    const { texts, refusals } = await convertMemoryStore({
      'content/assertions/A.md': assertion('A', [
        'last-verified: 2026-01-03',
        'addressed-by: [abc1234]',
        'diataxis: reference',
        'type: how-to',
      ]),
    });

    expect(refusals).toStrictEqual([]);
    expect(readFields(texts, 'records/assertions/a--01KDVDNA000000000000000001.md')).toStrictEqual({
      id: '01KDVDNA000000000000000001',
      'record-type': 'assertion',
      title: 'A',
      'created-at': '2026-01-01',
      'updated-at': '2026-01-02',
      tags: [],
      'addressed-by': ['abc1234'],
      'verified-at': '2026-01-03',
      diataxis: 'reference',
      type: 'how-to',
    });
  });

  it("renames an event's fields, keeps its id and cwd, and drops addresses", async () => {
    const { texts } = await convertMemoryStore({
      [`content/events/${OBSERVATION_ID}.md`]: [
        '---',
        'recordType: event',
        `id: ${OBSERVATION_ID}`,
        'captured-at: 2026-12-01T10:00:00Z',
        'cwd: /Users/someone/repos/example',
        'summary: The formatter reflowed a table',
        'type: mistake',
        'addresses: [01M8V89GP0MGJ8TB1X8118K39T]',
        '---',
        '',
        'The table lost its alignment.',
        '',
      ].join('\n'),
    });

    const text = texts.get(`records/observations/${OBSERVATION_ID}.md`) ?? '';
    expect(readNoteContent(text)).toMatchObject({
      fields: {
        id: OBSERVATION_ID,
        'record-type': 'observation',
        'created-at': '2026-12-01T10:00:00Z',
        cwd: '/Users/someone/repos/example',
        title: 'The formatter reflowed a table',
        type: 'mistake',
      },
      body: '\nThe table lost its alignment.\n',
    });
    expect(readNoteContent(text).fields).not.toHaveProperty('addresses');
  });

  it("keeps a source's text after its frontmatter byte for byte and dates its creation from date", async () => {
    const tail = '\n\n[[Not a link]] and `code`\r\nwithout a trailing newline';
    const { texts } = await convertMemoryStore({ 'content/sources/source-abc.md': `${sourceHead('Re: x')}${tail}` });

    const text = texts.get('records/sources/re-x--01KDVDNA000000000000000001.md') ?? '';
    expect(text.endsWith(`---${tail}`)).toBe(true);
    expect(readNoteContent(text).fields).toStrictEqual({
      id: '01KDVDNA000000000000000001',
      'record-type': 'document',
      kind: 'source',
      title: 'Re: x',
      'created-at': '2026-01-01',
      'external-id': 'email:<abc@mail.example.com>',
      date: '2026-01-01',
      author: 'Jane Doe',
      recipients: ['John Doe'],
      digest: DIGEST,
    });
  });

  it('converts a supersedes pair written as paths, and drops superseded-by', async () => {
    const { texts, refusals } = await convertMemoryStore({
      'content/assertions/New.md': assertion('New', ['supersedes: content/assertions/Old.md']),
      'content/assertions/Old.md': assertion('Old', ['superseded-by: content/assertions/New.md']),
    });

    expect(refusals).toStrictEqual([]);
    expect(readFields(texts, 'records/assertions/new--01KDVDNA000000000000000001.md')['supersedes']).toBe(
      'old--01KDVDNA000000000000000002',
    );
    expect(readFields(texts, 'records/assertions/old--01KDVDNA000000000000000002.md')).not.toHaveProperty(
      'superseded-by',
    );
  });

  it.each(['"[[Old]]"', "'[[Old\\|the old one]]'"])(
    'resolves supersedes written as the title link %s',
    async (link) => {
      const { texts } = await convertMemoryStore({
        'content/assertions/New.md': assertion('New', [`supersedes: ${link}`]),
        'content/assertions/sub/Old.md': assertion('Old'),
      });

      expect(readFields(texts, 'records/assertions/new--01KDVDNA000000000000000001.md')['supersedes']).toBe(
        'old--01KDVDNA000000000000000002',
      );
    },
  );

  it("turns a one-sided superseded-by into the other record's supersedes", async () => {
    const { texts, refusals } = await convertMemoryStore({
      'content/assertions/New.md': assertion('New'),
      'content/assertions/Old.md': assertion('Old', ['superseded-by: content/assertions/New.md']),
    });

    expect(refusals).toStrictEqual([]);
    expect(readFields(texts, 'records/assertions/new--01KDVDNA000000000000000001.md')['supersedes']).toBe(
      'old--01KDVDNA000000000000000002',
    );
  });

  it('refuses a pair whose sides conflict and a relation that does not name one record', async () => {
    const { refusals } = await convertMemoryStore({
      'content/assertions/A.md': assertion('A', ['supersedes: content/assertions/B.md']),
      'content/assertions/B.md': assertion('B', ['superseded-by: content/assertions/C.md']),
      'content/assertions/C.md': assertion('C', ['supersedes: content/assertions/D.md']),
      'content/assertions/D.md': assertion('D'),
      'content/assertions/E.md': assertion('E', ['supersedes: content/assertions/Missing.md']),
    });

    expect(refusals).toStrictEqual([
      { path: 'content/assertions/E.md', reason: 'supersedes does not name one record' },
      {
        path: 'content/assertions/A.md',
        reason: 'supersedes names content/assertions/B.md, whose superseded-by names content/assertions/C.md',
      },
      {
        path: 'content/assertions/B.md',
        reason: 'superseded-by names content/assertions/C.md, whose supersedes names content/assertions/D.md',
      },
    ]);
  });

  it('converts each sources entry to a URL object or a reference, and refuses any other entry', async () => {
    const { texts, refusals } = await convertMemoryStore({
      'content/assertions/A.md': assertion('A', ['sources: ["https://example.com/a", "[[source-abc]]", plain text]']),
      'content/sources/source-abc.md': `${sourceHead('Re: x')}\nDear all,\n`,
    });

    expect(refusals).toStrictEqual([
      { path: 'content/assertions/A.md', reason: 'the sources entry "plain text" is not a URL or a link to a record' },
    ]);
    expect(readFields(texts, 'records/assertions/a--01KDVDNA000000000000000001.md')['sources']).toStrictEqual([
      { url: 'https://example.com/a' },
      're-x--01KDVDNA000000000000000002',
    ]);
  });

  it("converts an event's sources and refuses a value that is not a list", async () => {
    const { texts, refusals } = await convertMemoryStore({
      [`content/events/${OBSERVATION_ID}.md`]: event(['sources: ["https://example.com/a", "[[source-abc]]"]']),
      'content/events/01M8V89GP0MGJ8TB1X8118K39T.md': event(
        ['sources: https://example.com/a'],
        '01M8V89GP0MGJ8TB1X8118K39T',
      ),
      'content/sources/source-abc.md': `${sourceHead('Re: x')}\nDear all,\n`,
    });

    expect(refusals).toStrictEqual([
      { path: 'content/events/01M8V89GP0MGJ8TB1X8118K39T.md', reason: 'sources is not a list' },
    ]);
    expect(readFields(texts, `records/observations/${OBSERVATION_ID}.md`)['sources']).toStrictEqual([
      { url: 'https://example.com/a' },
      're-x--01KDVDNA000000000000000001',
    ]);
  });

  it('rewrites a body link and refuses one that it cannot resolve', async () => {
    const { texts, refusals } = await convertMemoryStore({
      'content/assertions/A.md': `${assertion('A')}\nSee [[B]].\n`,
      'content/assertions/B.md': assertion('B'),
      'content/assertions/C.md': `${assertion('C')}\nSee [[Missing]].\n`,
    });

    expect(readNoteContent(texts.get('records/assertions/a--01KDVDNA000000000000000001.md') ?? '').body).toBe(
      '\nSee [[b--01KDVDNA000000000000000002|B]].\n',
    );
    expect(refusals).toStrictEqual([
      { path: 'content/assertions/C.md', reason: 'the link [[Missing]] does not resolve to a file' },
    ]);
  });
});

// region | Helpers

/** Builds a legacy assertion file, created on 2026-01-01 and updated on 2026-01-02, with further frontmatter lines. */
function assertion(title: string, lines: readonly string[] = []): string {
  return [
    '---',
    'recordType: assertion',
    `title: ${title}`,
    'created: 2026-01-01',
    'updated: 2026-01-02',
    'tags: []',
    ...lines,
    '---',
    '',
  ].join('\n');
}

/** Converts the records of a store held in memory, with a sequential minter. */
/** Builds a legacy event note with the given extra frontmatter lines. */
function event(lines: readonly string[], id = OBSERVATION_ID): string {
  return [
    '---',
    'recordType: event',
    `id: ${id}`,
    'captured-at: 2026-12-01T10:00:00Z',
    'cwd: /Users/someone/repos/example',
    'summary: The formatter reflowed a table',
    ...lines,
    '---',
    '',
    'Body.',
    '',
  ].join('\n');
}

async function convertMemoryStore(files: Record<string, string>): Promise<ReturnType<typeof convertRecords>> {
  const store = { '.kb/config.yaml': 'scope: Records for the conversion tests.\n', ...files };
  const { inventory } = await inventoryStore(createMemoryFileSource('/store', store));
  const { assignment } = assignPaths(inventory, createSequentialMinter());
  return convertRecords(buildLinkContext(inventory, assignment));
}

/** Returns the frontmatter of a converted file. */
function readFields(texts: ReadonlyMap<string, string>, path: string): Record<string, unknown> {
  return readNoteContent(texts.get(path) ?? '').fields;
}

/** Builds the frontmatter block of a legacy source dated 2026-01-01. */
function sourceHead(title: string): string {
  return [
    '---',
    'recordType: source',
    'external-id: email:<abc@mail.example.com>',
    'date: 2026-01-01',
    'author: Jane Doe',
    'recipients: [John Doe]',
    `title: "${title}"`,
    `digest: ${DIGEST}`,
    '---',
  ].join('\n');
}

// endregion | Helpers
