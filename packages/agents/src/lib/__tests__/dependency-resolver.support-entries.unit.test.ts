import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveClosure } from '../dependency-resolver.ts';
import {
  buildSingleSourceResolver,
  writeArtifact,
  writeArtifactWithBody,
  writeSkillPartial,
} from '../test-utils/resolver-fixtures.ts';

describe(resolveClosure, () => {
  let contentDir: string;

  beforeEach(async () => {
    contentDir = path.join(tmpdir(), `agents-test-resolver-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(contentDir, { recursive: true });
    await writeArtifact(contentDir, 'skill', 'target');
    await writeArtifact(contentDir, 'subagent', 'helper');
    await writeEntry(
      'entry.md',
      [
        '# Entry',
        '',
        '## Outer',
        '',
        '### Inner',
        '',
        'Run {skill:target}, then dispatch {subagent:helper}.',
        '',
        '## Optional',
        '',
        'Optionally run {skill?:target}.',
      ].join('\n'),
    );
  });

  afterEach(async () => {
    await rm(contentDir, { recursive: true, force: true });
  });

  describe('linked support-entry sections', () => {
    it("adds a linked section's required tokens to a skill's closure without a declaration", async () => {
      await writeArtifactWithBody(contentDir, 'skill', 'host', 'Follow [it](../_data/entry.md#inner).');

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure).toEqual({ rulebooks: [], skills: ['host', 'target'], subagents: ['helper'] });
    });

    it("adds them to a subagent's closure", async () => {
      await writeArtifactWithBody(contentDir, 'subagent', 'host', 'Follow [it](../skills/_data/entry.md#inner).');

      const closure = await resolveClosure({ subagent: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure).toEqual({ rulebooks: [], skills: ['target'], subagents: ['host', 'helper'] });
    });

    it("adds them to a rulebook's closure", async () => {
      await writeArtifactWithBody(contentDir, 'rulebook', 'host', 'Follow [it](../../skills/_data/entry.md#inner).');

      const closure = await resolveClosure({ rulebook: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure).toEqual({ rulebooks: ['host'], skills: ['target'], subagents: ['helper'] });
    });

    it('adds the tokens of subsections for a link to an enclosing heading', async () => {
      await writeArtifactWithBody(contentDir, 'skill', 'host', 'Follow [it](../_data/entry.md#outer).');

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure.skills.toSorted()).toEqual(['host', 'target']);
    });

    it('follows a link that an included partial contributes, resolved against the host file', async () => {
      await writeSkillPartial(contentDir, 'host', 'frag.md', 'Follow [it](../_data/entry.md#inner).');
      await writeArtifactWithBody(contentDir, 'skill', 'host', '# host\n\n<!-- include: _partials/frag.md / -->');

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure.skills.toSorted()).toEqual(['host', 'target']);
    });

    it('does not add an edge for a bare link or a section that holds only an optional token', async () => {
      await writeArtifactWithBody(
        contentDir,
        'skill',
        'host',
        'Read [it](../_data/entry.md) and [this](../_data/entry.md#optional).',
      );

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure).toEqual({ rulebooks: [], skills: ['host'], subagents: [] });
    });

    it("does not follow a support entry's link to another entry", async () => {
      await writeEntry('relay.md', '# Relay\n\n## Hop\n\nSee [the entry](entry.md#inner).');
      await writeArtifactWithBody(contentDir, 'skill', 'host', 'Follow [it](../_data/relay.md#hop).');

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure).toEqual({ rulebooks: [], skills: ['host'], subagents: [] });
    });

    it('drops a linked token that names the host itself', async () => {
      await writeEntry('self.md', '# Self\n\n## Back\n\nReturn to {skill:host}.');
      await writeArtifactWithBody(contentDir, 'skill', 'host', 'Follow [it](../_data/self.md#back).');

      const closure = await resolveClosure({ skill: ['host'] }, buildSingleSourceResolver(contentDir));

      expect(closure.skills).toEqual(['host']);
    });
  });

  /** Writes a support entry under the fixture root's `skills/_data/`. */
  async function writeEntry(name: string, body: string): Promise<void> {
    const filePath = path.join(contentDir, 'skills', '_data', name);
    await mkdir(path.dirname(filePath), { recursive: true });
    await writeFile(filePath, `${body}\n`, 'utf8');
  }
});
