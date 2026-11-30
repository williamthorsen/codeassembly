import {
  createMemoryFileStore,
  type FileStore,
  type MemoryFileStore,
} from '@williamthorsen/toolbelt.text-file-store/proposed';
import { describe, expect, it } from 'vitest';

import { renameDocument } from '../rename-document.ts';

describe(renameDocument, () => {
  it('moves the prompt and the visualization to the new name', async () => {
    const store = createMemoryFileStore({ 'old.md': '# Old', 'old.prompt-logic.json': '{}', 'other.md': '' });

    const result = await renameDocument(store, 'old', 'new');

    expect(result).toStrictEqual({ ok: true, name: 'new', oldFilesKept: [] });
    expect(await listNames(store)).toStrictEqual(['new.md', 'new.prompt-logic.json', 'other.md']);
    expect(await store.read('new.md')).toStrictEqual({ ok: true, text: '# Old' });
  });

  it('stores a legacy visualization under the current suffix', async () => {
    const store = createMemoryFileStore({ 'old.agent-logic.json': '{}' });

    await renameDocument(store, 'old', 'new');

    expect(await listNames(store)).toStrictEqual(['new.prompt-logic.json']);
  });

  it('moves the current visualization and removes the legacy one that it shadows', async () => {
    const store = createMemoryFileStore({ 'old.agent-logic.json': 'legacy', 'old.prompt-logic.json': 'current' });

    await renameDocument(store, 'old', 'new');

    expect(await listNames(store)).toStrictEqual(['new.prompt-logic.json']);
    expect(await store.read('new.prompt-logic.json')).toStrictEqual({ ok: true, text: 'current' });
  });

  it('leaves the store untouched for an unchanged name', async () => {
    const store = createMemoryFileStore({ 'old.md': '' });
    expect(await renameDocument(store, 'old', 'old')).toStrictEqual({ ok: true, name: 'old', oldFilesKept: [] });
    expect(await listNames(store)).toStrictEqual(['old.md']);
  });

  it('reports a document that the store does not hold as missing', async () => {
    const result = await renameDocument(createMemoryFileStore({ 'other.md': '' }), 'old', 'new');
    expect(result).toMatchObject({ ok: false, reason: 'missing' });
  });

  it('reports a new name that another document uses as in use, and leaves the store unchanged', async () => {
    const store = createMemoryFileStore({ 'old.md': '', 'new.agent-logic.json': '{}' });

    expect(await renameDocument(store, 'old', 'new')).toMatchObject({ ok: false, reason: 'in-use', stranded: [] });
    expect(await listNames(store)).toStrictEqual(['new.agent-logic.json', 'old.md']);
  });

  it('reports a store that cannot be listed as unavailable', async () => {
    const store = createMemoryFileStore({ 'old.md': '' });
    store.isUnreachable = true;
    expect(await renameDocument(store, 'old', 'new')).toStrictEqual({
      ok: false,
      reason: 'unavailable',
      problems: [{ path: '', message: 'The store could not be reached.' }],
      stranded: [],
    });
  });

  it('writes nothing under the new name when a read fails', async () => {
    const store = createMemoryFileStore({ 'old.md': 'prompt', 'old.prompt-logic.json': '{}' });

    const result = await renameDocument(failReadOf(store, 'old.prompt-logic.json'), 'old', 'new');

    expect(result).toStrictEqual({
      ok: false,
      reason: 'unavailable',
      problems: [{ path: 'old.prompt-logic.json', message: 'Unreachable.' }],
      stranded: [],
    });
    expect(await listNames(store)).toStrictEqual(['old.md', 'old.prompt-logic.json']);
  });

  it('leaves the document under its old name alone when a write fails', async () => {
    const store = createMemoryFileStore({ 'old.md': 'prompt', 'old.prompt-logic.json': '{}' });

    const result = await renameDocument(refuseWriteOf(store, 'new.prompt-logic.json'), 'old', 'new');

    expect(result).toStrictEqual({ ok: false, reason: 'refused', problems: [REFUSAL], stranded: [] });
    expect(await listNames(store)).toStrictEqual(['old.md', 'old.prompt-logic.json']);
  });

  it('names a file written under the new name that the rollback could not remove', async () => {
    const store = createMemoryFileStore({ 'old.md': 'prompt', 'old.prompt-logic.json': '{}' });
    const failing = refuseRemovalOf(refuseWriteOf(store, 'new.prompt-logic.json'), 'new.md');

    expect(await renameDocument(failing, 'old', 'new')).toMatchObject({ ok: false, stranded: ['new.md'] });
  });

  it('names an old file that the store kept once every write succeeded', async () => {
    const store = createMemoryFileStore({ 'old.md': 'prompt', 'old.prompt-logic.json': '{}' });

    const result = await renameDocument(refuseRemovalOf(store, 'old.md'), 'old', 'new');

    expect(result).toStrictEqual({ ok: true, name: 'new', oldFilesKept: ['old.md'] });
  });

  it('reports a case-only rename on a case-insensitive store as in use, and leaves the store unchanged', async () => {
    const store = createMemoryFileStore({ 'agent.md': 'prompt', 'agent.prompt-logic.json': '{}' });

    const result = await renameDocument(foldCase(store), 'agent', 'Agent');

    expect(result).toMatchObject({ ok: false, reason: 'in-use', stranded: [] });
    expect(await listNames(store)).toStrictEqual(['agent.md', 'agent.prompt-logic.json']);
  });
});

// region | Helpers
const REFUSAL = { path: '', message: 'Refused.' };

/** Wraps a store so that its read of the named file fails as unavailable. */
function failReadOf(store: FileStore, failing: string): FileStore {
  return {
    ...store,
    read: (name) =>
      name === failing
        ? Promise.resolve({ ok: false, reason: 'unavailable', message: 'Unreachable.' })
        : store.read(name),
  };
}

/** Wraps a memory store as a case-insensitive one, which stores and finds every name in lowercase. */
function foldCase(store: MemoryFileStore): FileStore {
  return {
    list: () => store.list(),
    read: (name) => store.read(name.toLowerCase()),
    remove: (name) => store.remove(name.toLowerCase()),
    write: (name, text, options) => store.write(name.toLowerCase(), text, options),
  };
}

/** Returns the names that the store lists, sorted. */
async function listNames(store: FileStore): Promise<string[]> {
  return (await store.list()).map(({ name }) => name).toSorted();
}

/** Wraps a store so that its removal of the named file fails. */
function refuseRemovalOf(store: FileStore, refused: string): FileStore {
  return {
    ...store,
    remove: (name) =>
      name === refused ? Promise.resolve({ ok: false, reason: 'refused', message: 'Refused.' }) : store.remove(name),
  };
}

/** Wraps a store so that its write of the named file fails. */
function refuseWriteOf(store: FileStore, refused: string): FileStore {
  return {
    ...store,
    write: (name, text, options) =>
      name === refused
        ? Promise.resolve({ ok: false, reason: 'refused', problems: [REFUSAL] })
        : store.write(name, text, options),
  };
}
// endregion | Helpers
