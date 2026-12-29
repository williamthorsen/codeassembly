import { describe, expect, it } from 'vitest';

import { createMemoryFileSource } from '../../test-utils/memory-file-source.ts';
import { inventoryStore } from '../inventory.ts';

const CONFIG = 'scope: Records for the inventory tests.\n';

const ASSERTION = [
  '---',
  'recordType: assertion',
  'title: Prettier wraps prose',
  'created: 2026-01-01',
  'updated: 2026-01-02',
  'tags: [formatting]',
  '---',
  '',
  'Prose wraps at 120 columns.',
  '',
].join('\n');

const EVENT = [
  '---',
  'recordType: event',
  'id: 01M8RGR080DGXHVM439037BC3H',
  'captured-at: 2026-12-01T10:00:00Z',
  'cwd: ~/repos/example',
  'summary: The formatter reflowed a table',
  '---',
  '',
].join('\n');

describe(inventoryStore, () => {
  it('sorts the files under content/ into records, notes, and other files', async () => {
    const { inventory, refusals } = await inventoryMemoryStore({
      '.kb/config.yaml': CONFIG,
      'README.md': '# Store\n',
      'content/assertions/tooling/Prettier wraps prose.md': ASSERTION,
      'content/events/01M8RGR080DGXHVM439037BC3H.md': EVENT,
      'content/_triage/Idea.md': 'An idea without frontmatter.\n',
      'content/_triage/Plan.md': '---\nstatus: open\n---\n\nA plan.\n',
      'content/_triage/diagram.png': 'binary',
      'content/LICENSE': 'text',
    });

    expect(refusals).toStrictEqual([]);
    expect(inventory.records.map((record) => [record.recordType, record.path])).toStrictEqual([
      ['assertion', 'content/assertions/tooling/Prettier wraps prose.md'],
      ['observation', 'content/events/01M8RGR080DGXHVM439037BC3H.md'],
    ]);
    expect(inventory.notes.map((note) => [note.path, note.head])).toStrictEqual([
      ['content/_triage/Idea.md', ''],
      ['content/_triage/Plan.md', '---\nstatus: open\n---\n'],
    ]);
    expect(inventory.otherFiles).toStrictEqual(['content/LICENSE', 'content/_triage/diagram.png']);
    expect(inventory.scope).toBe('Records for the inventory tests.');
    expect(inventory.visibility).toBe('private');
  });

  it('keeps the text after the frontmatter of a record as its tail', async () => {
    const { inventory } = await inventoryMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/assertions/A.md': ASSERTION,
    });

    expect(inventory.records[0]?.tail).toBe('\nProse wraps at 120 columns.\n');
  });

  it('reads the declared visibility', async () => {
    const { inventory } = await inventoryMemoryStore({ '.kb/config.yaml': `${CONFIG}visibility: shared\n` });

    expect(inventory.visibility).toBe('shared');
  });

  it('refuses a record that does not parse, a record type that it does not know, and broken frontmatter', async () => {
    const { inventory, refusals } = await inventoryMemoryStore({
      '.kb/config.yaml': CONFIG,
      'content/assertions/Untitled.md': '---\nrecordType: assertion\n---\n',
      'content/assertions/Deadline.md': '---\nrecordType: deadline\ntitle: Due\n---\n',
      'content/_triage/Broken.md': '---\ntitle: [unclosed\n---\n',
    });

    expect(inventory.records).toStrictEqual([]);
    expect(refusals.map((refusal) => refusal.path)).toStrictEqual([
      'content/_triage/Broken.md',
      'content/assertions/Deadline.md',
      'content/assertions/Untitled.md',
    ]);
    expect(refusals[0]?.reason).toMatch(/^the frontmatter does not parse/);
    expect(refusals[1]?.reason).toBe('recordType "deadline" is not assertion, event, or source');
    expect(refusals[2]?.reason).toMatch(/^the record does not parse: .*missing required field: title/);
  });

  it('refuses a store without a scope, whether or not it has a config file', async () => {
    const withoutScope = await inventoryMemoryStore({ '.kb/config.yaml': 'visibility: shared\n' });
    const withoutConfig = await inventoryMemoryStore({});

    for (const { refusals } of [withoutScope, withoutConfig]) {
      expect(refusals).toStrictEqual([
        { path: '.kb/config.yaml', reason: 'the store does not declare a scope, which store.yaml requires' },
      ]);
    }
  });

  it('refuses a config file that is not a valid config', async () => {
    const { refusals } = await inventoryMemoryStore({ '.kb/config.yaml': `${CONFIG}visibility: everyone\n` });

    expect(refusals).toHaveLength(1);
    expect(refusals[0]?.reason).toMatch(/^the file is not a valid config: visibility/);
  });
});

// region | Helpers

/** Inventories a store held in memory. */
function inventoryMemoryStore(files: Record<string, string>): ReturnType<typeof inventoryStore> {
  return inventoryStore(createMemoryFileSource('/store', files));
}

// endregion | Helpers
