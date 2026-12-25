import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findSupportEntryTokenDefects } from '../support-entry-tokens.ts';
import { buildRuleContext, createTempRoot, removeTempRoot, writeFileAt } from '../test-utils/rule-fixture.ts';

describe(findSupportEntryTokenDefects, () => {
  let root: string;

  beforeEach(async () => {
    root = await createTempRoot('support-entry-tokens');
    await writeSkill('target', '# Target\n');
  });

  afterEach(async () => {
    await removeTempRoot(root);
  });

  describe('token resolution', () => {
    it('reports a required token naming an artifact that resolves nowhere, against the entry', async () => {
      await writeFileAt(root, 'skills/_data/entry.md', '# Entry\n\nDelegate to {subagent:no-such-agent}.\n');

      const defects = await findSupportEntryTokenDefects(buildRuleContext(root));

      expect(defects).toHaveLength(1);
      expect(defects[0]).toMatchObject({ file: 'skills/_data/entry.md', kind: 'dependency' });
      expect(defects[0]?.detail).toContain('Line 3 invokes {subagent:no-such-agent}');
    });

    it('reports an optional token naming an artifact that resolves nowhere', async () => {
      await writeFileAt(root, 'skills/notes.md', '# Notes\n\nOptionally run {skill?:no-such-skill}.\n');

      const defects = await findSupportEntryTokenDefects(buildRuleContext(root));

      expect(defects.map((defect) => defect.detail)).toEqual([expect.stringContaining('{skill?:no-such-skill}')]);
    });

    it('passes a token whose target the root supplies', async () => {
      await writeFileAt(root, 'subagents/lib-agent.md', '---\nname: lib-agent\ndescription: Fixture.\n---\n');
      await writeFileAt(root, 'skills/_data/entry.md', '# Entry\n\nDelegate to {subagent:lib-agent}.\n');

      expect(await findSupportEntryTokenDefects(buildRuleContext(root))).toEqual([]);
    });
  });

  it('does not report a host that links a section with a required token and declares none of it', async () => {
    await writeFileAt(
      root,
      'skills/_data/entry.md',
      '# Entry\n\n## The section\n\nDo the work through {skill:target}.\n',
    );
    await writeSkill('host', '# Host\n\nFollow [the section](../_data/entry.md#the-section).\n');

    expect(await findSupportEntryTokenDefects(buildRuleContext(root))).toEqual([]);
  });

  /** Writes a skill under the fixture root. */
  async function writeSkill(slug: string, body: string): Promise<void> {
    await writeFileAt(root, `skills/${slug}/SKILL.md`, `---\nname: ${slug}\ndescription: Fixture.\n---\n\n${body}`);
  }
});
