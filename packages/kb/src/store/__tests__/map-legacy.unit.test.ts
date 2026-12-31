import { describe, expect, it } from 'vitest';

import { renderAssertion } from '../../records/assertion.ts';
import { renderEvent } from '../../records/event.ts';
import { renderSource } from '../../records/source.ts';
import { openFixtureStore } from '../../test-utils/open-fixture-store.ts';
import {
  buildLegacyAssertion,
  buildLegacyEvent,
  buildLegacySource,
  mapLegacyAssertion,
  mapLegacyEvent,
  mapLegacySource,
} from '../map-legacy.ts';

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
  it('reports a sources value that is not a list of strings', () => {
    const result = mapLegacyAssertion(
      {
        recordType: 'assertion',
        title: 'A',
        created: '2026-11-01',
        updated: '2026-12-01',
        tags: [],
        sources: 'https://example.com/a',
      },
      '\nBody.\n',
      'content/assertions/A.md',
    );

    expect(result).toStrictEqual({ ok: false, errors: ['sources: expected a list'] });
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

describe('the legacy inverse mappings', () => {
  it('rebuild every observation of the legacy fixture, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('legacy')).listObservations();

    expect(records).toHaveLength(2);
    for (const observation of records) {
      const { fields, body } = renderEvent(buildLegacyEvent(observation));
      expect(mapLegacyEvent(fields, body, observation.path)).toStrictEqual({ ok: true, record: observation });
    }
  });

  it('rebuild every assertion of the legacy fixture, superseded-by included, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('legacy')).listAssertions();

    expect(records).toHaveLength(2);
    for (const assertion of records) {
      const { fields, body } = renderAssertion(buildLegacyAssertion(assertion));
      expect(mapLegacyAssertion(fields, body, assertion.path)).toStrictEqual({ ok: true, record: assertion });
    }
  });

  it('rebuild every source of the legacy fixture, which maps back to the same record', async () => {
    const { records } = await (await openFixtureStore('legacy')).listSources();

    expect(records).toHaveLength(1);
    for (const source of records) {
      const { fields, body } = renderSource(buildLegacySource(source));
      expect(mapLegacySource(fields, body, source.path)).toStrictEqual({ ok: true, record: source });
    }
  });

  it('keep a superseded-by that is not a string in extra', () => {
    const assertion = buildLegacyAssertion({
      recordType: 'assertion',
      path: 'content/assertions/a.md',
      title: 'A',
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      tags: [],
      addressedBy: [],
      extra: { 'superseded-by': 3 },
      body: 'Body.\n',
    });

    expect(assertion.supersededBy).toBeUndefined();
    expect(assertion.extra).toStrictEqual({ 'superseded-by': 3 });
  });
});
