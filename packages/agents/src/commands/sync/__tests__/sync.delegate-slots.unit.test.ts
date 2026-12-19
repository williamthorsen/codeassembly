import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { makeFakeGit } from '../../../lib/test-utils/make-fake-git.ts';
import type { InstallOptions } from '../../../lib/types.ts';
import { declareFixtureSource } from '../../test-utils/declare-fixture-source.ts';
import { syncCommand } from '../sync.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

/** Frontmatter that makes a fixture skill the `github` delegate of the `pr-create` slot. */
const DELEGATE_GITHUB = 'delegate:\n  slot: pr-create\n  platform: github';
const SLOT = '<!-- delegate-slot: pr-create [github, bitbucket] -->';
const BITBUCKET_UNSERVED =
  '- `bitbucket`: No delegate is deployed for this platform. Stop, and report that no `bitbucket` delegate is deployed.';

describe('syncCommand with delegate slots', () => {
  let projectRoot: string;
  let contentDir: string;
  let homeDir: string;

  beforeEach(async () => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    homeDir = path.join(tmpdir(), `agents-test-sync-slots-home-${stamp}`);
    projectRoot = path.join(tmpdir(), `agents-test-sync-slots-proj-${stamp}`);
    contentDir = path.join(tmpdir(), `agents-test-sync-slots-content-${stamp}`);
    await mkdir(path.join(homeDir, '.claude'), { recursive: true });
    await mkdir(path.join(homeDir, '.rovo'), { recursive: true });
    await mkdir(path.join(projectRoot, '.agents'), { recursive: true });
    await mkdir(contentDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
    await rm(homeDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  });

  it("renders each deployed delegate in each harness's form and an unserved platform as not deployed", async () => {
    await writeLibrarySkill(contentDir, 'create-pr', `${SLOT}\n`);
    await writeLibrarySkill(contentDir, 'create-gh-pr', 'Create it.\n', DELEGATE_GITHUB);
    await declare(projectRoot, contentDir, ['skills:', '  use:', '    - create-pr', '    - create-gh-pr']);

    await syncCommand(makeOptions('all'), projectRoot, homeDir, fakeGit);

    expect(await readSkill(projectRoot, '.claude', 'create-pr')).toContain(
      `- \`github\`: /create-gh-pr\n${BITBUCKET_UNSERVED}`,
    );
    expect(await readSkill(projectRoot, '.rovo', 'create-pr')).toContain(
      `- \`github\`: !create-gh-pr\n${BITBUCKET_UNSERVED}`,
    );
  });

  it('renders a delegate that excludes a harness as not deployed on that harness', async () => {
    await writeLibrarySkill(contentDir, 'create-pr', `${SLOT}\n`);
    await writeLibrarySkill(
      contentDir,
      'create-gh-pr',
      'Create it.\n',
      `${DELEGATE_GITHUB}\nsupported-harnesses: claude`,
    );
    await declare(projectRoot, contentDir, ['skills:', '  use:', '    - create-pr', '    - create-gh-pr']);

    await syncCommand(makeOptions('all'), projectRoot, homeDir, fakeGit);

    expect(await readSkill(projectRoot, '.claude', 'create-pr')).toContain('- `github`: /create-gh-pr');
    expect(await readSkill(projectRoot, '.rovo', 'create-pr')).toContain(
      '- `github`: No delegate is deployed for this platform.',
    );
  });

  it('does not pull an undeclared delegate into the deployed set', async () => {
    await writeLibrarySkill(contentDir, 'create-pr', `${SLOT}\n`);
    await writeLibrarySkill(contentDir, 'create-gh-pr', 'Create it.\n', DELEGATE_GITHUB);
    await declare(projectRoot, contentDir, ['skills:', '  use:', '    - create-pr']);

    await syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit);

    expect(await readSkill(projectRoot, '.claude', 'create-pr')).toContain(
      '- `github`: No delegate is deployed for this platform.',
    );
  });

  it("fills a subagent's slot", async () => {
    await writeLibrarySubagent(contentDir, 'pr-agent', `${SLOT}\n`);
    await writeLibrarySkill(contentDir, 'create-gh-pr', 'Create it.\n', DELEGATE_GITHUB);
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - create-gh-pr',
      'subagents:',
      '  use:',
      '    - pr-agent',
    ]);

    await syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit);

    const deployed = await readFile(path.join(projectRoot, '.claude', 'agents', 'pr-agent.md'), 'utf8');
    expect(deployed).toContain('- `github`: /create-gh-pr');
    expect(deployed).not.toContain('<!-- delegate-slot:');
  });

  it('fails before writing when two deployed delegates serve one slot and platform', async () => {
    await writeLibrarySkill(contentDir, 'create-pr', `${SLOT}\n`);
    await writeLibrarySkill(contentDir, 'create-gh-pr', 'Create it.\n', DELEGATE_GITHUB);
    await writeLibrarySkill(contentDir, 'alt-gh-pr', 'Create it.\n', DELEGATE_GITHUB);
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - create-pr',
      '    - create-gh-pr',
      '    - alt-gh-pr',
    ]);

    await expect(syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /Delegates alt-gh-pr, create-gh-pr all serve platform "github" of delegate slot "pr-create"/,
    );
    expect(existsSync(path.join(projectRoot, '.claude', 'skills', 'create-pr'))).toBe(false);
  });

  it("fails on every harness when a delegate deployed to another harness serves a platform outside the slot's set", async () => {
    await writeLibrarySkill(contentDir, 'create-pr', `${SLOT}\n`);
    await writeLibrarySkill(
      contentDir,
      'create-gitlab-pr',
      'Create it.\n',
      'delegate:\n  slot: pr-create\n  platform: gitlab\nsupported-harnesses: rovo',
    );
    await declare(projectRoot, contentDir, ['skills:', '  use:', '    - create-pr', '    - create-gitlab-pr']);

    await expect(syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /Serves platform "gitlab" of delegate slot "pr-create"/,
    );
  });

  it('fails the run on a slot in a rulebook body', async () => {
    const dir = path.join(contentDir, 'guidance', 'rulebooks');
    await mkdir(dir, { recursive: true });
    await writeFile(
      path.join(dir, 'pr-rules.md'),
      `---\nslug: pr-rules\ndescription: Fixture\ndelivery: skill\n---\n\n# PR rules\n\n${SLOT}\n`,
      'utf8',
    );
    await declare(projectRoot, contentDir, ['rulebooks:', '  use:', '    - pr-rules']);

    await expect(syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /reason=no-deployed-set/,
    );
  });

  it('fails the run on a slot in a support entry', async () => {
    const dir = path.join(contentDir, 'skills', '_data');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'platforms.md'), `# Platforms\n\n${SLOT}\n`, 'utf8');
    await writeLibrarySkill(contentDir, 'create-pr', 'Body.\n');
    await declare(projectRoot, contentDir, ['skills:', '  use:', '    - create-pr']);

    await expect(syncCommand(makeOptions('claude'), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /reason=no-deployed-set/,
    );
  });
});

// region | Helpers

/** Writes the project-scope codeassembly.yaml from the given lines, with `contentDir` as its source. */
async function declare(projectRoot: string, contentDir: string, lines: ReadonlyArray<string>): Promise<void> {
  await declareFixtureSource(projectRoot, contentDir, `${lines.join('\n')}\n`);
}

/** Builds sync options targeting `harness`. */
function makeOptions(harness: InstallOptions['harness']): InstallOptions {
  return { harness, link: false, force: false, dryRun: false };
}

/** Reads a deployed skill's `SKILL.md` under the project's harness directory `dotDir`. */
async function readSkill(projectRoot: string, dotDir: string, slug: string): Promise<string> {
  return await readFile(path.join(projectRoot, dotDir, 'skills', slug, 'SKILL.md'), 'utf8');
}

/** Writes a fixture skill `skills/<slug>/SKILL.md`, adding `extraFrontmatter` after its `name:` line. */
async function writeLibrarySkill(contentDir: string, slug: string, body: string, extraFrontmatter = ''): Promise<void> {
  const dir = path.join(contentDir, 'skills', slug);
  await mkdir(dir, { recursive: true });
  const frontmatter = extraFrontmatter === '' ? `name: ${slug}` : `name: ${slug}\n${extraFrontmatter}`;
  await writeFile(path.join(dir, 'SKILL.md'), `---\n${frontmatter}\n---\n\n# ${slug}\n\n${body}`, 'utf8');
}

/** Writes a fixture subagent `subagents/<slug>.md`. */
async function writeLibrarySubagent(contentDir: string, slug: string, body: string): Promise<void> {
  const dir = path.join(contentDir, 'subagents');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${slug}.md`), `---\nname: ${slug}\n---\n\n# ${slug}\n\n${body}`, 'utf8');
}

// endregion | Helpers
