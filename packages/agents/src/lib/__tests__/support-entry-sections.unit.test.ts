import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  collectLinkedSectionTargets,
  createSupportEntryCarrierReader,
  mapTokenCarriers,
} from '../support-entry-sections.ts';

const ENTRY = [
  '# Entry',
  '',
  '## Outer',
  '',
  '### Inner',
  '',
  'Run {skill:inner-skill} and {subagent:inner-agent}.',
  '',
  '## Sibling',
  '',
  'Run {skill:sibling-skill}, optionally {skill?:optional-skill}.',
  '',
].join('\n');

describe(mapTokenCarriers, () => {
  it("attributes a required token to its own section and every enclosing one, but not to a sibling's", () => {
    const carriers = mapTokenCarriers(ENTRY);

    expect(carriers.get('inner')).toEqual([
      { kind: 'skill', slug: 'inner-skill' },
      { kind: 'subagent', slug: 'inner-agent' },
    ]);
    expect(carriers.get('outer')).toEqual(carriers.get('inner'));
    expect(carriers.get('sibling')).toEqual([{ kind: 'skill', slug: 'sibling-skill' }]);
    expect(carriers.get('entry')).toHaveLength(3);
  });

  it('leaves out optional and rulebook tokens', () => {
    const carriers = mapTokenCarriers('# Entry\n\nRun {skill?:maybe} under {rulebook:house-style}.\n');

    expect(carriers.size).toBe(0);
  });
});

describe(collectLinkedSectionTargets, () => {
  let contentDir: string;
  let hostFile: string;

  beforeEach(async () => {
    contentDir = path.join(tmpdir(), `agents-test-sections-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    hostFile = path.join(contentDir, 'skills', 'host', 'SKILL.md');
    await writeAt('skills/host/SKILL.md', '---\nname: host\ndescription: Fixture.\n---\n');
    await writeAt('skills/_data/entry.md', ENTRY);
  });

  afterEach(async () => {
    await rm(contentDir, { recursive: true, force: true });
  });

  it("returns the targets of the linked section's tokens", async () => {
    const targets = await collect('Follow [it](../_data/entry.md#sibling).');

    expect(targets).toEqual([{ kind: 'skill', slug: 'sibling-skill' }]);
  });

  it('returns the tokens of subsections for a link to an enclosing heading, once each', async () => {
    const targets = await collect('Follow [it](../_data/entry.md#outer) and [again](../_data/entry.md#inner).');

    expect(targets).toEqual([
      { kind: 'skill', slug: 'inner-skill' },
      { kind: 'subagent', slug: 'inner-agent' },
    ]);
  });

  it('returns nothing for a bare link', async () => {
    expect(await collect('Read [it](../_data/entry.md).')).toEqual([]);
  });

  it('returns nothing for a link to a file that is not a support entry', async () => {
    await writeAt('skills/other/SKILL.md', '---\nname: other\ndescription: Fixture.\n---\n\n## Part\n\n{skill:x}\n');
    await writeAt('guidance/rulebooks/notes.md', '# Notes\n\n## Part\n\n{skill:y}\n');

    const targets = await collect('See [a](../other/SKILL.md#part) and [b](../../guidance/rulebooks/notes.md#part).');

    expect(targets).toEqual([]);
  });

  it('returns nothing for a link to a support entry that does not exist', async () => {
    expect(await collect('Follow [it](../_data/missing.md#part).')).toEqual([]);
  });

  /** Collects the linked targets of a host body against the fixture root. */
  function collect(body: string): ReturnType<typeof collectLinkedSectionTargets> {
    return collectLinkedSectionTargets(body, hostFile, createSupportEntryCarrierReader(contentDir));
  }

  /** Writes a file under the fixture root, creating its directory. */
  async function writeAt(relativePath: string, content: string): Promise<void> {
    const filePath = path.join(contentDir, relativePath);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, content, 'utf8');
  }
});
