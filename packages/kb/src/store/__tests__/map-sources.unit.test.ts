import { describe, expect, it } from 'vitest';

import type { KbAssertionSource } from '../domain.ts';
import {
  classifyLegacySource,
  parseLegacySources,
  parseMemexSources,
  renderLegacySources,
  renderMemexSources,
} from '../map-sources.ts';

const STEM = 're-x--01KDVDNA000000000000000002';

describe(classifyLegacySource, () => {
  it('classifies a URL as external and any other string as a record reference as written', () => {
    expect(classifyLegacySource('https://example.com/a')).toStrictEqual({ url: 'https://example.com/a' });
    expect(classifyLegacySource('[[source-abc]]')).toStrictEqual({ record: '[[source-abc]]' });
    expect(classifyLegacySource('content/sources/source-abc.md')).toStrictEqual({
      record: 'content/sources/source-abc.md',
    });
  });

  it('rejects an empty string and a non-string', () => {
    expect(classifyLegacySource('  ')).toBeUndefined();
    expect(classifyLegacySource({ url: 'https://example.com/a' })).toBeUndefined();
  });
});

describe(parseLegacySources, () => {
  it('round-trips URLs and record references', () => {
    const value = ['https://example.com/a', '[[source-abc]]'];
    const parsed = parseLegacySources(value);

    expect(parsed).toStrictEqual({
      ok: true,
      sources: [{ url: 'https://example.com/a' }, { record: '[[source-abc]]' }],
    });
    expect(parsed.ok && renderLegacySources(parsed.sources)).toStrictEqual(value);
  });

  it('keeps an empty list', () => {
    expect(parseLegacySources([])).toStrictEqual({ ok: true, sources: [] });
  });

  it('reports a value that is not a list, and each entry that is not a non-empty string', () => {
    expect(parseLegacySources('https://example.com/a')).toStrictEqual({
      ok: false,
      errors: ['sources: expected a list'],
    });
    expect(parseLegacySources(['', { url: 'https://example.com/a' }])).toStrictEqual({
      ok: false,
      errors: [
        'sources: the entry "" is not a URL or a reference to a record',
        'sources: the entry {"url":"https://example.com/a"} is not a URL or a reference to a record',
      ],
    });
  });
});

describe(renderLegacySources, () => {
  it('keeps an external source that is not a bare URL as an object, which the legacy parser rejects', () => {
    const rendered = renderLegacySources([{ kind: 'email-thread', url: 'https://example.com/a' }]);

    expect(rendered).toStrictEqual([{ kind: 'email-thread', url: 'https://example.com/a' }]);
    expect(parseLegacySources(rendered).ok).toBe(false);
  });

  it('keeps a URL that the legacy parser would read as a record reference as an object, which it rejects', () => {
    const rendered = renderLegacySources([{ url: 'mailto:a@b.example' }]);

    expect(rendered).toStrictEqual([{ url: 'mailto:a@b.example' }]);
    expect(parseLegacySources(rendered).ok).toBe(false);
  });
});

describe(parseMemexSources, () => {
  it('round-trips references and external sources', () => {
    const value = [STEM, { url: 'https://example.com/a' }, { kind: 'email-thread', ref: 'msg-1' }];
    const expected: KbAssertionSource[] = [
      { record: STEM },
      { url: 'https://example.com/a' },
      { kind: 'email-thread', ref: 'msg-1' },
    ];
    const parsed = parseMemexSources(value);

    expect(parsed).toStrictEqual({ ok: true, sources: expected });
    expect(renderMemexSources(expected)).toStrictEqual(value);
  });

  it('accepts a bare ULID as a reference', () => {
    expect(parseMemexSources(['01KDVDNA000000000000000002'])).toStrictEqual({
      ok: true,
      sources: [{ record: '01KDVDNA000000000000000002' }],
    });
  });

  it('reports a string that is not a reference and an object that is not an external source', () => {
    expect(
      parseMemexSources(['[[source-abc]]', {}, { url: 'https://example.com/a', note: 'x' }, { url: '' }]),
    ).toStrictEqual({
      ok: false,
      errors: [
        'sources: the entry "[[source-abc]]" is not a record reference (<slug>--<ulid>)',
        'sources: the entry {} is not a reference or an object of kind, ref, and url',
        'sources: the entry {"url":"https://example.com/a","note":"x"} is not a reference or an object of kind, ref, and url',
        'sources: the entry {"url":""} is not a reference or an object of kind, ref, and url',
      ],
    });
  });
});
