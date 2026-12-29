import { describe, expect, it } from 'vitest';

import { mapLegacyAssertion, mapLegacyEvent, mapLegacySource } from '../map-legacy.ts';

const DIGEST = `sha256:${'a'.repeat(64)}`;

describe(mapLegacyEvent, () => {
  it('maps every event field onto its observation name and keeps undeclared fields in extra', () => {
    const result = mapLegacyEvent(
      {
        recordType: 'event',
        id: '01JH0000000000000000000001',
        'captured-at': '2026-12-01T10:00:00Z',
        session: 'session-1',
        cwd: '~/repos/example',
        summary: 'The formatter reflowed a table',
        tags: ['formatting'],
        'addressed-by': ['abc1234'],
        impact: 'high',
        repo: 'example/repo',
      },
      '\nBody.\n',
      'content/events/01JH0000000000000000000001.md',
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'observation',
        id: '01JH0000000000000000000001',
        path: 'content/events/01JH0000000000000000000001.md',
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

  it('reports the parser errors of a malformed event', () => {
    const result = mapLegacyEvent({ recordType: 'event' }, '', 'content/events/bad.md');

    expect(result).toMatchObject({ ok: false, errors: expect.arrayContaining(['missing required field: id']) });
  });
});

describe(mapLegacyAssertion, () => {
  it('maps every assertion field and moves superseded-by into extra', () => {
    const result = mapLegacyAssertion(
      {
        recordType: 'assertion',
        title: 'Prettier reflows Markdown tables',
        created: '2026-11-01',
        updated: '2026-12-01',
        'last-verified': '2026-12-02',
        tags: ['formatting'],
        supersedes: '[[Old note]]',
        'superseded-by': '[[Newer note]]',
        diataxis: 'explanation',
      },
      '\nBody.\n',
      'content/assertions/tooling/Prettier reflows Markdown tables.md',
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'assertion',
        path: 'content/assertions/tooling/Prettier reflows Markdown tables.md',
        title: 'Prettier reflows Markdown tables',
        createdAt: '2026-11-01',
        updatedAt: '2026-12-01',
        verifiedAt: '2026-12-02',
        tags: ['formatting'],
        addressedBy: [],
        supersedes: '[[Old note]]',
        extra: { diataxis: 'explanation', 'superseded-by': '[[Newer note]]' },
        body: 'Body.\n',
      },
    });
  });
});

describe(mapLegacySource, () => {
  it('maps a source onto a document of kind source without an id', () => {
    const result = mapLegacySource(
      {
        recordType: 'source',
        'external-id': 'email:<abc@mail.example.com>',
        date: '2026-12-01',
        author: 'Jane Doe',
        recipients: ['John Doe'],
        title: 'Re: formatting',
        digest: DIGEST,
      },
      '\nDear all.\n',
      'content/sources/source-abc.md',
    );

    expect(result).toStrictEqual({
      ok: true,
      record: {
        recordType: 'document',
        kind: 'source',
        path: 'content/sources/source-abc.md',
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
});
