import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { makeFakeGit } from '../../../lib/test-utils/make-fake-git.ts';
import { declareFixtureSource, FIXTURE_SOURCE_NAME } from '../../test-utils/declare-fixture-source.ts';
import { syncCommand } from '../sync.ts';
import { createSyncFixture } from '../test-utils/create-sync-fixture.ts';
import { renderReportText } from '../test-utils/render-report-text.ts';
import { writeSupportManifest } from '../test-utils/write-support-manifest.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

describe('sync support delivery through citations', () => {
  const fixture = createSyncFixture();
  const { makeOptions, writeFixtureRulebook, writeFixtureSupportFile } = fixture;

  it('delivers the support file that a declared skill links and leaves an uncited one undelivered', async () => {
    await writeFixtureSupportFile('_data/cited.md');
    await writeFixtureSupportFile('_data/uncited.md');
    await writeSkill('linker', 'See [the table](../_data/cited.md#block).');
    await declare('skills:\n  use:\n    - linker\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/cited.md'))).toBe(true);
    expect(existsSync(supportPath('_data/uncited.md'))).toBe(false);
  });

  it('delivers a support file that a skill names through a harness-home reference in an included partial', async () => {
    await writeFixtureSupportFile('_data/included.md');
    await mkdir(path.join(fixture.contentDir, '_partials'), { recursive: true });
    await writeFile(
      path.join(fixture.contentDir, '_partials', 'cite.md'),
      'Read `{harness_home_dir}/skills/_data/included.md`.\n',
      'utf8',
    );
    await writeSkill('includer', '<!-- include: ../../_partials/cite.md / -->');
    await declare('skills:\n  use:\n    - includer\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/included.md'))).toBe(true);
  });

  it.each([
    ['a rulebook skill', 'delivery: skill'],
    ['an ambient rulebook', 'delivery: ambient'],
  ])('delivers the support file that %s links', async (_label, frontmatter) => {
    await writeFixtureSupportFile('_data/rule-data.md');
    await writeFixtureRulebook('citer', frontmatter, 'See [data](../../skills/_data/rule-data.md).');
    await declare('rulebooks:\n  use:\n    - citer\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/rule-data.md'))).toBe(true);
  });

  it('delivers the support file that a declared subagent names through a harness-home reference', async () => {
    await writeFixtureSupportFile('_data/agent-data.md');
    await mkdir(path.join(fixture.contentDir, 'subagents'), { recursive: true });
    await writeFile(
      path.join(fixture.contentDir, 'subagents', 'citing-agent.md'),
      '---\nname: citing-agent\ndescription: Cites support\n---\n\nRead `{harness_home_dir}/skills/_data/agent-data.md`.\n',
      'utf8',
    );
    await declare('subagents:\n  use:\n    - citing-agent\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/agent-data.md'))).toBe(true);
  });

  it('delivers the support files that a delivered support file cites, transitively', async () => {
    await writeSupportFile('_data/first.md', 'See [second](second.md).\n');
    await writeSupportFile('_data/second.md', 'See [config](nested/config.json).\n');
    await writeSupportFile('_data/nested/config.json', '{}\n');
    await writeSkill('linker', 'See [first](../_data/first.md).');
    await declare('skills:\n  use:\n    - linker\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/second.md'))).toBe(true);
    expect(existsSync(supportPath('_data/nested/config.json'))).toBe(true);
  });

  it('delivers a support file that the manifest declares without any citation', async () => {
    await writeSupportFile('_data/work-types.json', '[]\n');
    await writeSupportManifest(fixture.contentDir, ['_data/work-types.json']);
    await declare('rulebooks:\n  use: []\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/work-types.json'))).toBe(true);
  });

  it('retracts a support file that an earlier run delivered once nothing cites it', async () => {
    await writeFixtureSupportFile('_data/cited.md');
    await writeFixtureSupportFile('_data/other.md');
    await writeSkill('linker', 'See [cited](../_data/cited.md) and [other](../_data/other.md).');
    await declare('skills:\n  use:\n    - linker\n');
    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);
    expect(existsSync(supportPath('_data/other.md'))).toBe(true);

    await writeSkill('linker', 'See [cited](../_data/cited.md).');
    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/cited.md'))).toBe(true);
    expect(existsSync(supportPath('_data/other.md'))).toBe(false);
  });

  it('names in a dry run exactly the support files that the real run then delivers and prunes', async () => {
    await writeFixtureSupportFile('_data/kept.md');
    await writeFixtureSupportFile('_data/dropped.md');
    await writeFixtureSupportFile('_data/added.md');
    await writeSkill('linker', 'See [kept](../_data/kept.md) and [dropped](../_data/dropped.md).');
    await declare('skills:\n  use:\n    - linker\n');
    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);
    await writeSkill('linker', 'See [kept](../_data/kept.md) and [added](../_data/added.md).');

    const preview = renderReportText(
      await syncCommand(makeOptions({ dryRun: true }), fixture.projectRoot, fixture.homeDir, fakeGit),
      { dryRun: true, level: 'info' },
    );
    const namespace = path.join(fixture.projectRoot, '.claude', 'skills', '_sources', FIXTURE_SOURCE_NAME);
    expect(preview).toContain(`deliver 2 source support file(s) to ${namespace}`);
    expect(preview).toContain(`retract source support ${path.join(namespace, '_data', 'dropped.md')} (not cited)`);
    expect(preview).not.toContain('kept.md');
    expect(existsSync(supportPath('_data/dropped.md'))).toBe(true);
    expect(existsSync(supportPath('_data/added.md'))).toBe(false);

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/kept.md'))).toBe(true);
    expect(existsSync(supportPath('_data/added.md'))).toBe(true);
    expect(existsSync(supportPath('_data/dropped.md'))).toBe(false);
  });

  it('retracts the namespace when the only citing skill is no longer declared', async () => {
    await writeFixtureSupportFile('_data/cited.md');
    await writeSkill('linker', 'See [cited](../_data/cited.md).');
    await declare('skills:\n  use:\n    - linker\n');
    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    await declare('skills:\n  use: []\n');
    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(path.join(fixture.projectRoot, '.claude', 'skills', '_sources', FIXTURE_SOURCE_NAME))).toBe(
      false,
    );
  });

  it('does not deliver a support file that only the harness guidance template cites to a project', async () => {
    await writeFixtureSupportFile('_data/home-only.md');
    const templateDir = path.join(fixture.contentDir, 'guidance', '_harnesses', 'claude');
    await mkdir(templateDir, { recursive: true });
    await writeFile(
      path.join(templateDir, 'CLAUDE.md'),
      'See `{harness_home_dir}/skills/_data/home-only.md`.\n',
      'utf8',
    );
    await declare('rulebooks:\n  use: []\n');

    await syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit);

    expect(existsSync(supportPath('_data/home-only.md'))).toBe(false);
  });

  it('fails the run before any write when a declared support entry names no support file', async () => {
    await writeFixtureSupportFile('_data/present.md');
    await writeSupportManifest(fixture.contentDir, ['_data/absent.md']);
    await writeSkill('linker', 'See [present](../_data/present.md).');
    await declare('skills:\n  use:\n    - linker\n');

    await expect(syncCommand(makeOptions(), fixture.projectRoot, fixture.homeDir, fakeGit)).rejects.toThrow(
      /support entry "_data\/absent\.md" does not name any support file/,
    );
    expect(existsSync(path.join(fixture.projectRoot, '.claude', 'skills', 'linker'))).toBe(false);
  });

  // region | Helpers

  /** Writes the project declaration naming the fixture source and `yaml`. */
  async function declare(yaml: string): Promise<void> {
    await declareFixtureSource(fixture.projectRoot, fixture.contentDir, yaml);
  }

  /** Returns where the fixture source's support file at `relPath` deploys in the project domain. */
  function supportPath(relPath: string): string {
    return path.join(fixture.projectRoot, '.claude', 'skills', '_sources', FIXTURE_SOURCE_NAME, relPath);
  }

  /** Writes a skill into the fixture source whose body is `body`. */
  async function writeSkill(slug: string, body: string): Promise<void> {
    const dir = path.join(fixture.contentDir, 'skills', slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${slug}\ndescription: ${slug}\n---\n\n${body}\n`, 'utf8');
  }

  /** Writes a support file under the fixture source's `skills/` containing `content`. */
  async function writeSupportFile(relPath: string, content: string): Promise<void> {
    const file = path.join(fixture.contentDir, 'skills', relPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, content, 'utf8');
  }

  // endregion | Helpers
});
