import { openStores } from '@williamthorsen/memex';
import { describe, expect, it } from 'vitest';
import { stringify } from 'yaml';

import { createMemoryFileSource } from '../../src/test-utils/memory-file-source.ts';
import { readShippedSchemaFiles } from '../../src/test-utils/shipped-schemas.ts';

const OBSERVATION_ID = '01JH0000000000000000000001';
const ASSERTION_ID = '01JH0000000000000000000002';
const SOURCE_ID = '01JH0000000000000000000003';
const DIGEST = `sha256:${'0'.repeat(64)}`;

const OBSERVATION_FIELDS = {
  id: OBSERVATION_ID,
  'record-type': 'observation',
  title: 'The formatter reflowed a table',
  'created-at': '2026-12-01T10:00:00Z',
  session: 'session-1',
  cwd: '~/repos/example',
  tags: ['formatting'],
  'addressed-by': ['https://example.com/pull/1'],
  impact: 'medium',
};

const ASSERTION_FIELDS = {
  id: ASSERTION_ID,
  'record-type': 'assertion',
  title: 'Prettier reflows Markdown tables',
  'created-at': '2026-11-01',
  'updated-at': '2026-12-01',
  'verified-at': '2026-12-01',
  tags: ['formatting'],
  diataxis: 'explanation',
  'addressed-by': ['abc1234'],
};

const SOURCE_FIELDS = {
  id: SOURCE_ID,
  'record-type': 'document',
  kind: 'source',
  title: 'Re: formatting',
  'created-at': '2026-12-01',
  date: '2026-12-01',
  'external-id': 'email:<abc@mail.example.com>',
  author: 'Jane Doe',
  recipients: ['John Doe'],
  digest: DIGEST,
};

describe('shipped schemas', () => {
  it('accept an observation, an assertion, and a source that hold every declared field', async () => {
    const findings = await validateRecords([
      ['observations', OBSERVATION_FIELDS],
      ['assertions', ASSERTION_FIELDS],
      ['sources', SOURCE_FIELDS],
    ]);

    expect(findings).toStrictEqual([]);
  });

  it('accept an observation that holds a field that the schema does not declare', async () => {
    const findings = await validateRecords([['observations', { ...OBSERVATION_FIELDS, repo: 'example/repo' }]]);

    expect(findings).toStrictEqual([]);
  });

  it.each([
    ['an observation without `cwd`', 'observations', omit(OBSERVATION_FIELDS, 'cwd')],
    ['an assertion without `updated-at`', 'assertions', omit(ASSERTION_FIELDS, 'updated-at')],
    ['an assertion without `tags`', 'assertions', omit(ASSERTION_FIELDS, 'tags')],
    ['a source without `digest`', 'sources', omit(SOURCE_FIELDS, 'digest')],
    ['a source whose digest is malformed', 'sources', { ...SOURCE_FIELDS, digest: 'md5:abc' }],
    ['an observation whose impact is undeclared', 'observations', { ...OBSERVATION_FIELDS, impact: 'severe' }],
  ])('report %s', async (_label, directory, fields) => {
    const findings = await validateRecords([[directory, fields]]);

    expect(findings).toContainEqual(expect.objectContaining({ code: 'schema', severity: 'error' }));
  });
});

// region | Helpers

/** Validates the records in a memory store that declares the shipped schemas, returning its error findings. */
async function validateRecords(
  records: ReadonlyArray<readonly [string, Readonly<Record<string, unknown>>]>,
): Promise<unknown[]> {
  const files: Record<string, string> = { ...(await readShippedSchemaFiles()), 'store.yaml': renderManifest() };
  for (const [directory, fields] of records) {
    const stem = fields['record-type'] === 'observation' ? String(fields['id']) : `record--${String(fields['id'])}`;
    files[`records/${directory}/${stem}.md`] = `---\n${stringify(fields)}---\n`;
  }
  const stores = await openStores([createMemoryFileSource('/store', files)]);
  const findings = await stores.validate();
  return findings.filter((finding) => finding.severity === 'error');
}

/** Returns a copy of `fields` without `key`. */
function omit(fields: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(fields).filter(([name]) => name !== key));
}

/** Renders a `store.yaml` that declares the three types that the shipped schemas define. */
function renderManifest(): string {
  return stringify({
    'spec-version': 1,
    id: 'schema-test',
    title: 'Schema test',
    scope: 'Records that the schema tests validate.',
    visibility: 'private',
    'record-types': {
      observation: { schema: 'schemas/observation.schema.json', directory: 'observations', 'has-slug': false },
      assertion: { schema: 'schemas/assertion.overlay.schema.json', directory: 'assertions' },
      document: { kinds: { source: { schema: 'schemas/source.overlay.schema.json', directory: 'sources' } } },
    },
  });
}

// endregion | Helpers
