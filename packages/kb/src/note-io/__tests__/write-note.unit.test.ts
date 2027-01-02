import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { pathExists } from '../../filesystem/exists.ts';
import { isKbLayoutError } from '../../layout/kb-layout-error.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import { makeMemexStore, makeStore } from '../../test-utils/make-store.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { readNoteContent } from '../read-note.ts';
import { renderNote, writeNote } from '../write-note.ts';

describe(renderNote, () => {
  it('assembles fences, frontmatter, a blank line, and the body', () => {
    const note = renderNote({ recordType: 'event', summary: 'a glitch' }, 'The body.\n');
    expect(note).toBe('---\nrecordType: event\nsummary: a glitch\n---\n\nThe body.\n');
  });

  it.each(['', '\n'])('ends a note whose body is %j at the closing fence', (body) => {
    const note = renderNote({ recordType: 'event' }, body);
    expect(note).toBe('---\nrecordType: event\n---\n');
  });

  it('round-trips an empty-body note through readNoteContent byte for byte', () => {
    const content = '---\nrecordType: event\nsummary: a glitch\n---\n';
    const read = readNoteContent(content);
    expect(renderNote(read.fields, read.body)).toBe(content);
  });

  it('round-trips fields and body through readNoteContent', () => {
    const fields = { title: 'A note', tags: ['git', 'rebase'] };
    const read = readNoteContent(renderNote(fields, '\nThe body.\n'));
    expect(read.error).toBeUndefined();
    expect(read.fields).toEqual(fields);
    expect(read.body).toBe('\nThe body.\n');
  });
});

describe(writeNote, () => {
  it('writes a note that reads back to the same fields and body', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'kb-note-io-'));
    const path = join(dir, 'note.md');
    const fields = { recordType: 'assertion', title: 'Atomic', tags: ['a'] };
    try {
      await writeNote(path, fields, '\nBody text.\n');
      const read = readNoteContent(await readFile(path, 'utf8'));
      expect(read.fields).toEqual(fields);
      expect(read.body).toBe('\nBody text.\n');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('writes a note inside a store in the legacy layout', async () => {
    const store = await makeStore({});
    const path = join(store, 'note.md');

    await writeNote(path, { recordType: 'event' }, '');

    expect(await pathExists(path)).toBe(true);
  });

  it('refuses a note inside a store in the memex layout and does not write it', async () => {
    const store = await makeMemexStore();
    const path = join(store, 'records', 'note.md');

    const refusal = writeNote(path, { title: 'Refused' }, '');

    await expect(refusal).rejects.toSatisfy(isKbLayoutError);
    await expect(refusal).rejects.toThrow(/createObservation.*@williamthorsen\/kb\/store/);
    expect(await pathExists(path)).toBe(false);
  });
});

describe('writeNote, in a store that requires a higher writer level', () => {
  it('throws a KbWriteGuardError and writes nothing', async () => {
    const store = await makeStore({});
    await requireHigherWriterLevel(store);
    const path = join(store, 'content/assertions/Note.md');

    await expect(writeNote(path, { recordType: 'assertion' }, 'Body.\n')).rejects.toSatisfy(isKbWriteGuardError);
    expect(await pathExists(path)).toBe(false);
  });
});
