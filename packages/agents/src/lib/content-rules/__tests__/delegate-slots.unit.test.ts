import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { findDelegateSlotDefects } from '../delegate-slots.ts';
import { buildRuleContext, createTempRoot, removeTempRoot, writeFileAt } from '../test-utils/rule-fixture.ts';

const SLOT = '<!-- delegate-slot: pr-create [github, bitbucket] -->';

describe(findDelegateSlotDefects, () => {
  let root: string;

  beforeEach(async () => {
    root = await createTempRoot('delegate-slots');
  });

  afterEach(async () => {
    await removeTempRoot(root);
  });

  it('reports nothing for a delegate of a declared slot and platform', async () => {
    await writeSkill(root, 'create-pr', '', SLOT);
    await writeSkill(root, 'create-gh-pr', delegateOf('pr-create', 'github'));

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude', 'rovo'])).toEqual([]);
  });

  it('reports a delegate whose slot the content root does not declare', async () => {
    await writeSkill(root, 'create-gh-pr', delegateOf('pr-create', 'github'));

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude'])).toEqual([
      {
        file: 'skills/create-gh-pr/SKILL.md',
        kind: 'invocation',
        detail: 'Serves delegate slot "pr-create", which no skill or subagent in the content root declares.',
      },
    ]);
  });

  it("accepts a delegate whose slot only a skill's secondary Markdown file declares", async () => {
    await writeSkill(root, 'create-pr', '');
    await writeFileAt(root, 'skills/create-pr/reference/platforms.md', `${SLOT}\n`);
    await writeSkill(root, 'create-gh-pr', delegateOf('pr-create', 'github'));

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude'])).toEqual([]);
  });

  it("reports a slot that a skill's secondary Markdown file declares with a different set", async () => {
    await writeSkill(root, 'create-pr', '', SLOT);
    await writeFileAt(root, 'skills/create-pr/reference.md', '<!-- delegate-slot: pr-create [github] -->\n');

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude'])).toEqual([
      expect.objectContaining({
        detail: expect.stringContaining('skills/create-pr/reference.md declares it with [github]'),
      }),
    ]);
  });

  it("reports a delegate whose platform is outside its slot's set", async () => {
    await writeSkill(root, 'create-pr', '', SLOT);
    await writeSkill(root, 'create-gitlab-pr', delegateOf('pr-create', 'gitlab'));

    const defects = await findDelegateSlotDefects(buildRuleContext(root), ['claude']);

    expect(defects).toEqual([
      expect.objectContaining({
        file: 'skills/create-gitlab-pr/SKILL.md',
        detail: expect.stringContaining('Serves platform "gitlab" of delegate slot "pr-create"'),
      }),
    ]);
  });

  it('reports two delegates for one slot and platform once, naming each harness', async () => {
    await writeSkill(root, 'create-pr', '', SLOT);
    await writeSkill(root, 'create-gh-pr', delegateOf('pr-create', 'github'));
    await writeSkill(root, 'alt-gh-pr', delegateOf('pr-create', 'github'));

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude', 'rovo'])).toEqual([
      {
        file: 'skills/alt-gh-pr/SKILL.md',
        kind: 'collision',
        detail:
          'Delegates alt-gh-pr, create-gh-pr all serve platform "github" of delegate slot "pr-create" on claude, ' +
          'rovo. Deploy one delegate per slot and platform.',
      },
    ]);
  });

  it('accepts two delegates for one slot and platform that deploy to different harnesses', async () => {
    await writeSkill(root, 'create-pr', '', SLOT);
    await writeSkill(root, 'create-gh-pr', `${delegateOf('pr-create', 'github')}\nsupported-harnesses: claude`);
    await writeSkill(root, 'rovo-gh-pr', `${delegateOf('pr-create', 'github')}\nsupported-harnesses: rovo`);

    expect(await findDelegateSlotDefects(buildRuleContext(root), ['claude', 'rovo'])).toEqual([]);
  });

  it('reports a slot declared with different sets, counting a partial once per host', async () => {
    await writeFileAt(root, 'skills/_partials/pr-slot.md', `${SLOT}\n`);
    await writeSkill(root, 'create-pr', '', '<!-- include: ../_partials/pr-slot.md / -->');
    await writeSkill(root, 'merge-pr', '', '<!-- include: ../_partials/pr-slot.md / -->');
    await writeFileAt(
      root,
      'subagents/pr-agent.md',
      '---\nname: pr-agent\n---\n\n<!-- delegate-slot: pr-create [github] -->\n',
    );

    const defects = await findDelegateSlotDefects(buildRuleContext(root), ['claude']);

    expect(defects).toEqual([
      expect.objectContaining({
        file: 'subagents/pr-agent.md',
        detail: expect.stringContaining('Declares delegate slot "pr-create" with the set [github]'),
      }),
    ]);
  });
});

// region | Helpers

/** Returns frontmatter that makes a skill the delegate of `slot` for `platform`. */
function delegateOf(slot: string, platform: string): string {
  return `delegate:\n  slot: ${slot}\n  platform: ${platform}`;
}

/** Writes `skills/<slug>/SKILL.md` with `extraFrontmatter` after its `name:` line and `body` below its heading. */
async function writeSkill(root: string, slug: string, extraFrontmatter: string, body = ''): Promise<void> {
  const frontmatter = extraFrontmatter === '' ? `name: ${slug}` : `name: ${slug}\n${extraFrontmatter}`;
  await writeFileAt(root, `skills/${slug}/SKILL.md`, `---\n${frontmatter}\n---\n\n# ${slug}\n\n${body}\n`);
}

// endregion | Helpers
