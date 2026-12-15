import { describe, expect, it } from 'vitest';

import { buildSourcePath, deriveSourceBasename } from '../../layout/index.ts';
import { readNoteContent } from '../../note-io/read-note.ts';
import { renderFrontmatterFields } from '../../note-io/yaml-fields.ts';
import { computeSourceDigest, type KbSource, parseSource, renderSource } from '../source.ts';

const document = 'Hello,\n\nThe terms are attached.\n';

const validFields = {
  recordType: 'source',
  'external-id': 'email:<abc@mail.example.com>',
  date: '2026-12-01T10:00:00Z',
  author: 'sender@example.com',
  recipients: ['one@example.com', 'two@example.com'],
  title: 'Terms',
  digest: computeSourceDigest(document),
};

describe(computeSourceDigest, () => {
  it('returns sha256: and 64 hex digits', () => {
    expect(computeSourceDigest('')).toBe('sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });
});

describe(deriveSourceBasename, () => {
  it('derives a stable, file-safe basename of source- and 24 hex digits', () => {
    const basename = deriveSourceBasename('email:<abc@mail.example.com>');
    expect(basename).toMatch(/^source-[0-9a-f]{24}$/);
    expect(deriveSourceBasename('email:<abc@mail.example.com>')).toBe(basename);
    expect(deriveSourceBasename('email:<other@mail.example.com>')).not.toBe(basename);
  });

  it('places the record under content/sources/', () => {
    const id = 'email:<abc@mail.example.com>';
    expect(buildSourcePath(id)).toBe(`content/sources/${deriveSourceBasename(id)}.md`);
  });
});

describe(parseSource, () => {
  it('parses a well-formed source and takes the document after the separating newline', () => {
    const result = parseSource(validFields, `\n${document}`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.externalId).toBe('email:<abc@mail.example.com>');
    expect(result.record.recipients).toEqual(['one@example.com', 'two@example.com']);
    expect(result.record.document).toBe(document);
  });

  it('accepts an empty recipients list and an absent title', () => {
    const { title: _title, ...withoutTitle } = validFields;
    const result = parseSource({ ...withoutTitle, recipients: [] }, '\n');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.title).toBeUndefined();
    expect(result.record.recipients).toEqual([]);
  });

  it('reports one error per missing required field', () => {
    const result = parseSource({ recordType: 'source' }, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([
      'missing required field: external-id',
      'missing required field: author',
      'missing required field: date',
      'missing required field: recipients',
      'missing required field: digest',
    ]);
  });

  it.each([
    ['recordType', 'assertion', 'recordType: expected "source"'],
    ['date', '1 Dec 2026', 'date: expected a YYYY-MM-DD or YYYY-MM-DDTHH:MM:SSZ date'],
    ['recipients', 'one@example.com', 'recipients: must be a list'],
    ['title', '', 'title: expected a non-empty string'],
    ['digest', 'md5:abc', 'digest: expected "sha256:" and 64 lowercase hex digits'],
  ])('rejects a malformed %s', (field, value, error) => {
    const result = parseSource({ ...validFields, [field]: value }, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toEqual([error]);
  });

  it('preserves other fields in extra', () => {
    const result = parseSource({ ...validFields, mailbox: 'inbox' }, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.extra).toEqual({ mailbox: 'inbox' });
  });
});

describe(renderSource, () => {
  it.each([
    ['a plain document', document],
    ['a document that starts with a newline', '\nIndented start.\n'],
    ['a document without a final newline', 'No final newline'],
    ['an empty document', ''],
    ['a document with CRLF line endings', 'Line one\r\nLine two\r\n'],
  ])('round-trips %s through note content byte for byte', (_label, text) => {
    const record: KbSource = {
      recordType: 'source',
      externalId: 'email:<abc@mail.example.com>',
      date: '2026-12-01',
      author: 'sender@example.com',
      recipients: [],
      digest: computeSourceDigest(text),
      extra: {},
      document: text,
    };
    const { fields, body } = renderSource(record);
    const content = `---\n${renderFrontmatterFields(fields)}\n---\n${body}`;
    const read = readNoteContent(content);
    const result = parseSource(read.fields, read.body);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record).toEqual(record);
  });

  it('orders the declared fields before extra', () => {
    const result = parseSource({ mailbox: 'inbox', ...validFields }, `\n${document}`);
    if (!result.ok) throw new Error(result.errors.join('; '));
    expect(Object.keys(renderSource(result.record).fields)).toEqual([
      'recordType',
      'external-id',
      'date',
      'author',
      'recipients',
      'title',
      'digest',
      'mailbox',
    ]);
  });
});
