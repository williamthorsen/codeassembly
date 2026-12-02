import { describe, expect, it } from 'vitest';

import { pathsFindings } from '../../lints/paths.ts';
import { renderNote } from '../../note-io/write-note.ts';
import { EVENT_IMPACT_LEVELS, isEventImpact, type KbEvent, parseEvent, renderEvent } from '../event.ts';

const HOME = '/Users/someone';

const validFields = {
  recordType: 'event',
  id: '01HZCEVENTAAAAAAAAAAAAAAAA',
  'captured-at': '2026-06-18T09:41:02Z',
  session: 'session-abc',
  cwd: '/tmp/work',
  summary: 'Noticed a phantomwidget glitch',
};

describe(parseEvent, () => {
  it('parses a well-formed event', () => {
    const result = parseEvent(validFields, '\nThe body.\n');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.id).toBe('01HZCEVENTAAAAAAAAAAAAAAAA');
    expect(result.record.capturedAt).toBe('2026-06-18T09:41:02Z');
  });

  it('reports a missing required field', () => {
    const { summary: _summary, ...withoutSummary } = validFields;
    const result = parseEvent(withoutSummary, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toContain('summary');
  });

  it('rejects an invalid captured-at', () => {
    const result = parseEvent({ ...validFields, 'captured-at': 'whenever' }, '');
    expect(result.ok).toBe(false);
  });

  it('parses an event captured without a session', () => {
    const { session: _session, ...withoutSession } = validFields;
    const result = parseEvent(withoutSession, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.session).toBeUndefined();
  });

  it('reads a stored empty session as absent rather than as an empty string', () => {
    const result = parseEvent({ ...validFields, session: '' }, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.session).toBeUndefined();
    expect(result.record.extra).toEqual({});
  });

  it('reports a non-string session', () => {
    const result = parseEvent({ ...validFields, session: 42 }, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toContain('session');
  });

  it('reads tags and addressed-by as typed fields, not extra', () => {
    const result = parseEvent({ ...validFields, tags: ['fix'], 'addressed-by': ['#849'] }, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.tags).toEqual(['fix']);
    expect(result.record.addressedBy).toEqual(['#849']);
    expect(result.record.extra).toEqual({});
  });

  it('defaults tags and addressed-by to empty lists when absent', () => {
    const result = parseEvent(validFields, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.tags).toEqual([]);
    expect(result.record.addressedBy).toEqual([]);
  });

  it('reports a non-list addressed-by', () => {
    const result = parseEvent({ ...validFields, 'addressed-by': 42 }, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toContain('addressed-by');
  });

  it('preserves unknown fields in extra', () => {
    const result = parseEvent({ ...validFields, repo: 'owner/name' }, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.extra).toEqual({ repo: 'owner/name' });
  });

  it('reads a valid impact as a typed field, not extra', () => {
    const result = parseEvent({ ...validFields, impact: 'high' }, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.impact).toBe('high');
    expect(result.record.extra).toEqual({});
  });

  it('leaves impact undefined when absent', () => {
    const result = parseEvent(validFields, '');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.record.impact).toBeUndefined();
  });

  it('rejects an out-of-enum impact', () => {
    const result = parseEvent({ ...validFields, impact: 'urgent' }, '');
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.join(' ')).toContain('impact');
  });

  it('accepts a cwd in either the ~/ form or the absolute form, verbatim', () => {
    for (const cwd of ['~/repos/x', '/Users/someone/repos/x']) {
      const result = parseEvent({ ...validFields, cwd }, '');
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.record.cwd).toBe(cwd);
    }
  });
});

describe(isEventImpact, () => {
  it('accepts each declared level and rejects anything else', () => {
    for (const level of EVENT_IMPACT_LEVELS) {
      expect(isEventImpact(level)).toBe(true);
    }
    expect(isEventImpact('urgent')).toBe(false);
    expect(isEventImpact(2)).toBe(false);
    expect(isEventImpact(undefined)).toBe(false);
  });
});

describe(renderEvent, () => {
  it('round-trips a well-formed event through parse', () => {
    const parsed = parseEvent(
      { ...validFields, repo: 'owner/name', tags: ['fix'], 'addressed-by': ['#849'] },
      '\nThe body.\n',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { fields, body } = renderEvent(parsed.record);
    expect(parseEvent(fields, body)).toEqual(parsed);
  });

  it('omits session when the event has none', () => {
    const { session: _session, ...withoutSession } = validFields;
    const parsed = parseEvent(withoutSession, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const keys = Object.keys(renderEvent(parsed.record).fields);
    expect(keys).toEqual(['recordType', 'id', 'captured-at', 'cwd', 'summary']);
  });

  it('drops the empty session of a record stored before session became optional', () => {
    const parsed = parseEvent({ ...validFields, session: '' }, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(renderEvent(parsed.record).fields)).not.toContain('session');
  });

  it('omits an empty session on a record composed directly rather than parsed', () => {
    const record: KbEvent = {
      recordType: 'event',
      id: '01HZCEVENTAAAAAAAAAAAAAAAA',
      capturedAt: '2026-06-18T09:41:02Z',
      session: '',
      cwd: '/tmp/work',
      summary: 'Noticed a phantomwidget glitch',
      tags: [],
      addressedBy: [],
      extra: {},
      body: '',
    };
    expect(Object.keys(renderEvent(record).fields)).not.toContain('session');
  });

  it('omits tags and addressed-by when empty', () => {
    const parsed = parseEvent(validFields, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const keys = Object.keys(renderEvent(parsed.record).fields);
    expect(keys).not.toContain('tags');
    expect(keys).not.toContain('addressed-by');
  });

  it('emits tags and addressed-by after the leading fields and before extra', () => {
    const parsed = parseEvent({ ...validFields, repo: 'owner/name', tags: ['fix'], 'addressed-by': ['#849'] }, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const keys = Object.keys(renderEvent(parsed.record).fields);
    expect(keys).toEqual([
      'recordType',
      'id',
      'captured-at',
      'session',
      'cwd',
      'summary',
      'tags',
      'addressed-by',
      'repo',
    ]);
  });

  it('emits only the event fields, never title, created, or updated', () => {
    const parsed = parseEvent(validFields, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const keys = Object.keys(renderEvent(parsed.record).fields);
    expect(keys).not.toContain('title');
    expect(keys).not.toContain('created');
    expect(keys).not.toContain('updated');
  });

  it('omits impact when unset', () => {
    const parsed = parseEvent(validFields, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(Object.keys(renderEvent(parsed.record).fields)).not.toContain('impact');
  });

  it('emits impact after addressed-by and before extra', () => {
    const parsed = parseEvent({ ...validFields, 'addressed-by': ['#849'], impact: 'critical', repo: 'owner/name' }, '');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const keys = Object.keys(renderEvent(parsed.record).fields);
    expect(keys).toEqual([
      'recordType',
      'id',
      'captured-at',
      'session',
      'cwd',
      'summary',
      'addressed-by',
      'impact',
      'repo',
    ]);
  });

  it('round-trips an event that declares impact', () => {
    const parsed = parseEvent({ ...validFields, impact: 'high' }, '\nThe body.\n');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const { fields, body } = renderEvent(parsed.record);
    expect(parseEvent(fields, body)).toEqual(parsed);
  });

  it.each([
    ['a path under home', `${HOME}/repos/x`, '~/repos/x'],
    ['the home directory itself', HOME, '~'],
    ['a path outside home', '/tmp/work', '/tmp/work'],
    ['a path already in ~/ form', '~/repos/x', '~/repos/x'],
    ['a sibling directory that shares the home prefix', `${HOME}x/y`, `${HOME}x/y`],
  ])('writes the cwd of %s as expected', (_label, cwd, expected) => {
    expect(renderEvent(buildEvent(cwd), { home: HOME }).fields['cwd']).toBe(expected);
  });

  it('matches a home given with a trailing slash', () => {
    expect(renderEvent(buildEvent(`${HOME}/repos/x`), { home: `${HOME}/` }).fields['cwd']).toBe('~/repos/x');
  });

  it('renders an event captured under home that the paths lint accepts', () => {
    const { fields, body } = renderEvent(buildEvent(`${HOME}/repos/x`), { home: HOME });
    expect(pathsFindings({ path: 'event.md', content: renderNote(fields, body) })).toEqual([]);
  });
});

// region | Helpers

/** Builds a minimal event whose only varying field is `cwd`. */
function buildEvent(cwd: string): KbEvent {
  return {
    recordType: 'event',
    id: '01HZCEVENTAAAAAAAAAAAAAAAA',
    capturedAt: '2026-06-18T09:41:02Z',
    cwd,
    summary: 'Noticed a phantomwidget glitch',
    tags: [],
    addressedBy: [],
    extra: {},
    body: '',
  };
}

// endregion | Helpers
