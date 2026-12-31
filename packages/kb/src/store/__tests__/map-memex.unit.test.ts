import type { MemexRecord } from '@williamthorsen/memex';
import { describe, expect, it } from 'vitest';

import { openFixtureStore } from '../../test-utils/open-fixture-store.ts';
import {
  buildMemexAssertion,
  buildMemexObservation,
  buildMemexSource,
  mapMemexAssertion,
  mapMemexObservation,
  mapMemexSource,
} from '../map-memex.ts';

const DIGEST = `sha256:${'a'.repeat(64)}`;

describe(mapMemexObservation, () => {
  it('maps every observation field and keeps undeclared fields in extra', () => {
    const result = mapMemexObservation(
      makeRecord('records/observations/01JH0000000000000000000001.md', {
        id: '01JH0000000000000000000001',
        'record-type': 'observation',
        title: 'The formatter reflowed a table',
        'created-at': '2026-12-01T10:00:00Z',
        session: 'session-1',
        cwd: '~/repos/example',
        tags: ['formatting'],
        'addressed-by': ['abc1234'],
        impact: 'high',
        repo: 'example/repo',
      }),
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'observation',
        id: '01JH0000000000000000000001',
        path: 'records/observations/01JH0000000000000000000001.md',
        createdAt: '2026-12-01T10:00:00Z',
        title: 'The formatter reflowed a table',
        session: 'session-1',
        cwd: '~/repos/example',
        tags: ['formatting'],
        addressedBy: ['abc1234'],
        impact: 'high',
        extra: { repo: 'example/repo' },
        body: 'Body.\n',
      },
    });
  });

  it('keeps a blank line that begins the body', () => {
    const result = mapMemexObservation(
      makeRecord(
        'records/observations/01JH0000000000000000000001.md',
        {
          id: '01JH0000000000000000000001',
          'record-type': 'observation',
          title: 'The formatter reflowed a table',
          'created-at': '2026-12-01T10:00:00Z',
          cwd: '~/repos/example',
        },
        '\nBody.\n',
      ),
    );

    expect(result.ok && result.record.body).toBe('\nBody.\n');
  });

  it('names the memex fields in the errors of a malformed observation', () => {
    const result = mapMemexObservation(
      makeRecord('records/observations/01JH0000000000000000000001.md', {
        id: '01JH0000000000000000000001',
        'record-type': 'event',
        cwd: '~',
      }),
    );

    expect(result).toStrictEqual({
      ok: false,
      errors: [
        'record-type: expected "observation"',
        'missing required field: title',
        'missing required field: created-at',
      ],
    });
  });
});

describe(mapMemexAssertion, () => {
  it('maps every assertion field, taking its id from the record', () => {
    const result = mapMemexAssertion(
      makeRecord('records/assertions/tooling/prettier-reflows-markdown-tables--01JH0000000000000000000002.md', {
        id: '01JH0000000000000000000002',
        'record-type': 'assertion',
        title: 'Prettier reflows Markdown tables',
        'created-at': '2026-11-01',
        'updated-at': '2026-12-01',
        'verified-at': '2026-12-02',
        tags: ['formatting'],
        supersedes: 'old-note--01JH0000000000000000000009',
        diataxis: 'explanation',
      }),
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'assertion',
        id: '01JH0000000000000000000002',
        path: 'records/assertions/tooling/prettier-reflows-markdown-tables--01JH0000000000000000000002.md',
        title: 'Prettier reflows Markdown tables',
        createdAt: '2026-11-01',
        updatedAt: '2026-12-01',
        verifiedAt: '2026-12-02',
        tags: ['formatting'],
        addressedBy: [],
        supersedes: 'old-note--01JH0000000000000000000009',
        extra: { diataxis: 'explanation' },
        body: 'Body.\n',
      },
    });
  });

  it('names the memex fields in the errors of a malformed assertion', () => {
    const result = mapMemexAssertion(
      makeRecord('records/assertions/a--01JH0000000000000000000002.md', {
        id: '01JH0000000000000000000002',
        'record-type': 'assertion',
        title: 'A',
        tags: [],
      }),
    );

    expect(result).toStrictEqual({
      ok: false,
      errors: ['missing required field: created-at', 'missing required field: updated-at'],
    });
  });
  it('reports a sources entry that is not a reference or an external source', () => {
    const result = mapMemexAssertion(
      makeRecord('records/assertions/a--01M6A6FT00X189XMNG7FX7ZBA5.md', {
        id: '01M6A6FT00X189XMNG7FX7ZBA5',
        'record-type': 'assertion',
        title: 'A',
        'created-at': '2026-11-01',
        'updated-at': '2026-12-01',
        tags: [],
        sources: ['https://example.com/a'],
      }),
    );

    expect(result).toStrictEqual({
      ok: false,
      errors: ['sources: the entry "https://example.com/a" is not a record reference (<slug>--<ulid>)'],
    });
  });
});

describe(mapMemexSource, () => {
  it('maps a document of kind source, leaving its created-at out of the record', () => {
    const result = mapMemexSource(
      makeRecord(
        'records/sources/re-formatting--01JH0000000000000000000003.md',
        {
          id: '01JH0000000000000000000003',
          'record-type': 'document',
          kind: 'source',
          title: 'Re: formatting',
          'created-at': '2026-12-01',
          date: '2026-12-01',
          'external-id': 'email:<abc@mail.example.com>',
          author: 'Jane Doe',
          recipients: ['John Doe'],
          digest: DIGEST,
        },
        'Dear all.\n',
      ),
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'document',
        kind: 'source',
        id: '01JH0000000000000000000003',
        path: 'records/sources/re-formatting--01JH0000000000000000000003.md',
        externalId: 'email:<abc@mail.example.com>',
        date: '2026-12-01',
        author: 'Jane Doe',
        recipients: ['John Doe'],
        title: 'Re: formatting',
        digest: DIGEST,
        extra: {},
        document: 'Dear all.\n',
      },
    });
  });

  it('keeps a blank line that begins the document, which its digest covers', () => {
    const result = mapMemexSource(
      makeRecord(
        'records/sources/re-formatting--01JH0000000000000000000003.md',
        {
          id: '01JH0000000000000000000003',
          'record-type': 'document',
          kind: 'source',
          date: '2026-12-01',
          'external-id': 'email:<abc@mail.example.com>',
          author: 'Jane Doe',
          recipients: [],
          digest: DIGEST,
        },
        '\nDear all.\n',
      ),
    );

    expect(result.ok && result.record.document).toBe('\nDear all.\n');
  });

  it('reports a document of another kind', () => {
    const result = mapMemexSource(
      makeRecord('records/contract--01JH0000000000000000000003.md', {
        id: '01JH0000000000000000000003',
        'record-type': 'document',
        kind: 'contract',
        date: '2026-12-01',
        'external-id': 'x',
        author: 'a',
        recipients: [],
        digest: DIGEST,
      }),
    );

    expect(result).toStrictEqual({ ok: false, errors: ['kind: expected "source"'] });
  });
});

describe('the memex inverse mappings', () => {
  it('rebuild every observation of the memex fixture, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('memex')).listObservations();

    expect(records).toHaveLength(2);
    for (const observation of records) {
      const { fields, body } = buildMemexObservation(observation);
      expect(fields['id']).toBe(observation.id);
      expect(mapMemexObservation(makeRecord(observation.path, fields, body))).toStrictEqual({
        ok: true,
        record: observation,
      });
    }
  });

  it('rebuild every assertion of the memex fixture, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('memex')).listAssertions();

    expect(records).toHaveLength(2);
    for (const assertion of records) {
      const { fields, body } = buildMemexAssertion(assertion);
      expect(mapMemexAssertion(makeRecord(assertion.path, fields, body))).toStrictEqual({
        ok: true,
        record: assertion,
      });
    }
  });

  it('rebuild every source of the memex fixture, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('memex')).listSources();

    expect(records).toHaveLength(1);
    for (const source of records) {
      const { fields, body } = buildMemexSource(source);
      expect(fields).toMatchObject({ 'record-type': 'document', kind: 'source' });
      expect(mapMemexSource(makeRecord(source.path, fields, body))).toStrictEqual({ ok: true, record: source });
    }
  });

  it('open the frontmatter with the id and the record type', () => {
    const { fields } = buildMemexObservation({
      recordType: 'observation',
      id: '01JH0000000000000000000001',
      path: 'records/observations/01JH0000000000000000000001.md',
      createdAt: '2026-12-01T10:00:00Z',
      title: 'T',
      cwd: '~',
      tags: [],
      addressedBy: [],
      extra: {},
      body: '',
    });

    expect(Object.keys(fields).slice(0, 2)).toStrictEqual(['id', 'record-type']);
  });
});

// region | Helpers

/** Builds a memex record as `openStores` returns it, with a fixed store and version. */
function makeRecord(path: string, fields: Record<string, unknown>, body = 'Body.\n'): MemexRecord {
  return { id: String(fields['id']), fields, body, path, storeId: 'test-store', version: 'v1' };
}

// endregion | Helpers
