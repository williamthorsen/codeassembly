import { createMemoryFileStore, type FileStore } from '@williamthorsen/toolbelt.text-file-store/proposed';
import { describe, expect, it } from 'vitest';

import { deleteDocument } from '../delete-document.ts';

describe(deleteDocument, () => {
  it('removes the prompt and the visualization under both suffixes, and leaves other documents alone', async () => {
    const store = createMemoryFileStore({
      'old.md': '',
      'old.prompt-logic.json': '{}',
      'old.agent-logic.json': '{}',
      'old-2.md': '',
      'other.prompt-logic.json': '{}',
    });

    const result = await deleteDocument(store, 'old');

    expect(result).toStrictEqual({ ok: true, filesKept: [], problems: [] });
    expect(await listNames(store)).toStrictEqual(['old-2.md', 'other.prompt-logic.json']);
  });

  it('deletes a document that has only a visualization', async () => {
    const store = createMemoryFileStore({ 'old.prompt-logic.json': '{}' });
    expect(await deleteDocument(store, 'old')).toStrictEqual({ ok: true, filesKept: [], problems: [] });
    expect(await listNames(store)).toStrictEqual([]);
  });

  it('deletes a document that has only a prompt', async () => {
    const store = createMemoryFileStore({ 'old.md': '' });
    expect(await deleteDocument(store, 'old')).toStrictEqual({ ok: true, filesKept: [], problems: [] });
    expect(await listNames(store)).toStrictEqual([]);
  });

  it('names a file that the store kept, with its problem, and removes the others', async () => {
    const store = createMemoryFileStore({ 'old.md': '', 'old.prompt-logic.json': '{}' });

    const result = await deleteDocument(refuseRemovalOf(store, 'old.md'), 'old');

    expect(result).toStrictEqual({
      ok: true,
      filesKept: ['old.md'],
      problems: [{ path: 'old.md', message: 'Refused.' }],
    });
    expect(await listNames(store)).toStrictEqual(['old.md']);
  });

  it('counts a file that is already gone when its removal runs as removed', async () => {
    const store = createMemoryFileStore({ 'old.md': '' });
    const racing: FileStore = {
      ...store,
      remove: () => Promise.resolve({ ok: false, reason: 'missing', message: '' }),
    };

    expect(await deleteDocument(racing, 'old')).toStrictEqual({ ok: true, filesKept: [], problems: [] });
  });

  it('reports a document that the store does not hold as missing', async () => {
    const result = await deleteDocument(createMemoryFileStore({ 'other.md': '' }), 'old');
    expect(result).toStrictEqual({
      ok: false,
      reason: 'missing',
      problems: [{ path: '', message: 'old is not stored.' }],
    });
  });

  it('reports a store that cannot be listed as unavailable', async () => {
    const store = createMemoryFileStore({ 'old.md': '' });
    store.isUnreachable = true;
    expect(await deleteDocument(store, 'old')).toStrictEqual({
      ok: false,
      reason: 'unavailable',
      problems: [{ path: '', message: 'The store could not be reached.' }],
    });
  });
});

// region | Helpers
/** Returns the names that the store lists, sorted. */
async function listNames(store: FileStore): Promise<string[]> {
  return (await store.list()).map(({ name }) => name).toSorted();
}

/** Wraps a store so that it refuses to remove the named file. */
function refuseRemovalOf(store: FileStore, refused: string): FileStore {
  return {
    ...store,
    remove: (name) =>
      name === refused ? Promise.resolve({ ok: false, reason: 'refused', message: 'Refused.' }) : store.remove(name),
  };
}
// endregion | Helpers
