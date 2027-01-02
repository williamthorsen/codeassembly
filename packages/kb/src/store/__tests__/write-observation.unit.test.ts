import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import { readDirectoryFiles } from '../../test-utils/read-directory-files.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { openKbStore } from '../open-kb-store.ts';
import {
  createObservation,
  type NewObservation,
  type ObservationChanges,
  updateObservation,
} from '../write-observation.ts';

const LAYOUTS = ['legacy', 'memex'] as const;
const EXISTING_ID = '01M8RGR080DGXHVM439037BC3H';
const NEW_ID = '01M8Z0000000000000000000AB';
const ESCAPING_IDS = ['../notes/x', String.raw`a\b`, '..', '.', '', 'a\0b'];

const NEW_OBSERVATION: NewObservation = {
  id: NEW_ID,
  createdAt: '2026-12-03T09:30:00Z',
  title: 'A new observation',
  session: 'session-9',
  cwd: '~/repos/example',
  tags: ['writing'],
  addressedBy: [],
  impact: 'medium',
  extra: { repo: 'example/repo' },
  body: 'What happened.\n',
};

describe(createObservation, () => {
  it.each(LAYOUTS)('writes an observation that reads back with the same fields (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await createObservation({ root, observation: NEW_OBSERVATION });

    expect(result.ok).toBe(true);
    const read = await (await openKbStore({ root })).getObservation(NEW_ID);
    expect(read).toStrictEqual({ recordType: 'observation', path: expectedPath(layout, NEW_ID), ...NEW_OBSERVATION });
    expect(result).toStrictEqual({ ok: true, record: read });
  });

  it.each(LAYOUTS)('refuses an id that the store already contains as exists (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await createObservation({ root, observation: { ...NEW_OBSERVATION, id: EXISTING_ID } });

    expect(result).toMatchObject({ ok: false, reason: 'exists' });
  });

  it.each(LAYOUTS)('refuses an observation that kb does not accept, without writing (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const observation: NewObservation = { ...NEW_OBSERVATION, createdAt: 'yesterday' };

    const result = await createObservation({ root, observation });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
    expect(await (await openKbStore({ root })).getObservation(NEW_ID)).toBeUndefined();
  });

  it.each(LAYOUTS)('refuses an id that is not a single filename segment, without writing (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    for (const id of ESCAPING_IDS) {
      const result = await createObservation({ root, observation: { ...NEW_OBSERVATION, id } });

      expect(result, id).toMatchObject({ ok: false, reason: 'invalid' });
    }
    await expect(readFile(join(root, 'content', 'notes', 'x.md'), 'utf8')).rejects.toThrow();
  });

  it('writes a cwd under the home directory in ~/ form', async () => {
    const root = await copyFixtureStore('memex');

    await createObservation({ root, observation: { ...NEW_OBSERVATION, cwd: '/home/jo/repos/x' }, home: '/home/jo' });

    expect((await (await openKbStore({ root })).getObservation(NEW_ID))?.cwd).toBe('~/repos/x');
  });
});

describe(updateObservation, () => {
  it.each(LAYOUTS)('changes the named fields and keeps the rest (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const before = await (await openKbStore({ root })).getObservation(EXISTING_ID);

    const result = await updateObservation({
      root,
      id: EXISTING_ID,
      changes: { title: 'A retitled observation', addressedBy: ['abc1234', 'def5678'], extra: { model: 'm-1' } },
    });

    const after = await (await openKbStore({ root })).getObservation(EXISTING_ID);
    expect(result).toStrictEqual({ ok: true, record: after });
    expect(after).toStrictEqual({
      ...before,
      title: 'A retitled observation',
      addressedBy: ['abc1234', 'def5678'],
      extra: { ...before?.extra, model: 'm-1' },
    });
  });

  it.each(LAYOUTS)('removes an impact set to undefined (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await updateObservation({ root, id: EXISTING_ID, changes: { impact: undefined } });

    expect(result.ok && result.record.impact).toBeUndefined();
    expect((await (await openKbStore({ root })).getObservation(EXISTING_ID))?.impact).toBeUndefined();
  });

  it('rewrites only the changed lines of a memex record, under the same file name', async () => {
    const root = await copyFixtureStore('memex');
    const path = join(root, expectedPath('memex', EXISTING_ID));
    const before = await readFile(path, 'utf8');

    await updateObservation({ root, id: EXISTING_ID, changes: { title: 'A retitled observation' } });

    const after = await readFile(path, 'utf8');
    expect(after).toBe(before.replace('title: The formatter reflowed a table', 'title: A retitled observation'));
  });

  it.each(LAYOUTS)('refuses a change to a provenance field and leaves the file as it was (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const path = join(root, expectedPath(layout, EXISTING_ID));
    const before = await readFile(path, 'utf8');

    const result = await updateObservation({ root, id: EXISTING_ID, changes: { extra: { repo: 'other/repo' } } });

    expect(result).toStrictEqual({ ok: false, reason: 'invalid', errors: ['repo: a provenance field cannot change'] });
    expect(await readFile(path, 'utf8')).toBe(before);
  });

  it.each(LAYOUTS)('refuses the removal of a required field (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const changes: ObservationChanges = {};
    // A caller outside TypeScript can pass `undefined` where the type does not allow it.
    Reflect.set(changes, 'title', undefined);

    const result = await updateObservation({ root, id: EXISTING_ID, changes });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it.each(LAYOUTS)('refuses an impact that kb does not accept (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    const changes: ObservationChanges = {};
    Reflect.set(changes, 'impact', 'enormous');

    const result = await updateObservation({ root, id: EXISTING_ID, changes });

    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it.each(LAYOUTS)('refuses an id that is not a single filename segment (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    for (const id of ESCAPING_IDS) {
      const result = await updateObservation({ root, id, changes: { title: 'x' } });

      expect(result, id).toMatchObject({ ok: false, reason: 'invalid' });
    }
  });

  it.each(LAYOUTS)('reports an id that the store does not contain as not-found (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);

    const result = await updateObservation({ root, id: NEW_ID, changes: { title: 'x' } });

    expect(result).toMatchObject({ ok: false, reason: 'not-found' });
  });
});

describe('the observation writers, on a store that requires a higher writer level', () => {
  it.each(LAYOUTS)('refuse as outdated and leave the store unchanged (%s)', async (layout) => {
    const root = await copyFixtureStore(layout);
    await requireHigherWriterLevel(root);
    const before = await readDirectoryFiles(root);

    const created = await createObservation({ root, observation: NEW_OBSERVATION });
    const updated = await updateObservation({ root, id: EXISTING_ID, changes: { title: 'x' } });

    expect(created).toMatchObject({ ok: false, reason: 'outdated' });
    expect(updated).toMatchObject({ ok: false, reason: 'outdated' });
    expect(await readDirectoryFiles(root)).toStrictEqual(before);
  });
});

// region | Helpers

/** Returns the store-relative path of an observation in a layout. */
function expectedPath(layout: 'legacy' | 'memex', id: string): string {
  return layout === 'legacy' ? `content/events/${id}.md` : `records/observations/${id}.md`;
}

// endregion | Helpers
