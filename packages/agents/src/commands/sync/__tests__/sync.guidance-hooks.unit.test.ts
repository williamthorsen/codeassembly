import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { makeFakeGit } from '../../../lib/test-utils/make-fake-git.ts';
import type { InstallOptions } from '../../../lib/types.ts';
import { declareFixtureSource } from '../../test-utils/declare-fixture-source.ts';
import type { GuidanceHookAdvisory } from '../hook-bindings.ts';
import type { SyncPlan } from '../sync-plan.ts';
import { syncCommand } from '../sync.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

describe('syncCommand with guidance-hook bindings', () => {
  let projectRoot: string;
  let contentDir: string;
  // Because targeting reads the home tier's declaration and detects installed harnesses under it, every run below
  // is given a temp home rather than the developer's own.
  let homeDir: string;

  beforeEach(async () => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    homeDir = path.join(tmpdir(), `agents-test-sync-hooks-home-${stamp}`);
    projectRoot = path.join(tmpdir(), `agents-test-sync-hooks-proj-${stamp}`);
    contentDir = path.join(tmpdir(), `agents-test-sync-hooks-content-${stamp}`);
    await mkdir(homeDir, { recursive: true });
    await mkdir(path.join(projectRoot, '.agents'), { recursive: true });
    await mkdir(contentDir, { recursive: true });
    await writeOverlays(contentDir);
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
    await rm(homeDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  });

  it('fills a declared skill and subagent with the guidance bound to their hook', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', 'Write the code.\n\n<!-- guidance-hook: impl -->\n');
    await writeLibrarySubagent(contentDir, 'coder', 'Write the code.\n\n<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout preferences\n\nGroup source by role.\n');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'subagents:',
      '  use:',
      '    - coder',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);

    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

    for (const deployed of [
      await readFile(path.join(projectRoot, '.claude', 'skills', 'implement-plan', 'SKILL.md'), 'utf8'),
      await readFile(path.join(projectRoot, '.claude', 'agents', 'coder.md'), 'utf8'),
    ]) {
      expect(deployed).toContain('<!-- codeassembly-guidance-hook:impl:start -->');
      expect(deployed).toContain('<!-- rulebook:layout-preferences -->');
      expect(deployed).toContain('## Layout preferences');
      expect(deployed).toContain('Group source by role.');
      expect(deployed).not.toContain('<!-- guidance-hook:');
    }
  });

  it('names the bound rulebook version directly below the open marker', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout preferences\n\nRules.\n', 'hook', '4');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);

    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

    const deployed = await readFile(path.join(projectRoot, '.claude', 'skills', 'implement-plan', 'SKILL.md'), 'utf8');
    expect(deployed).toContain('<!-- rulebook:layout-preferences -->\n<!-- rulebook-version: 4 -->');
  });

  it('deploys a bound rulebook by its own delivery mode without a separate declaration', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout preferences\n\nRules.\n', 'skill');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);

    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

    const consultSkill = path.join(projectRoot, '.claude', 'skills', 'consult-layout-preferences', 'SKILL.md');
    expect(existsSync(consultSkill)).toBe(true);
  });

  it('leaves a hook not named by any binding contributing nothing at all', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', 'Prose.\n\n<!-- guidance-hook: glossary -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout preferences\n\nRules.\n');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);

    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

    const deployed = await readFile(path.join(projectRoot, '.claude', 'skills', 'implement-plan', 'SKILL.md'), 'utf8');
    expect(deployed).not.toContain('guidance-hook');
    expect(deployed).not.toContain('Layout preferences');
  });

  it('fails when a binding names a rulebook that does not exist, naming the slug and the hook', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - ghost-preferences',
    ]);

    await expect(syncCommand(makeOptions(), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /Guidance hook "impl" binds rulebook "ghost-preferences"/,
    );
    expect(existsSync(path.join(projectRoot, '.claude'))).toBe(false);
  });

  it('fails when a bound rulebook declares a guidance hook of its own', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\n<!-- guidance-hook: nested -->\n');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);

    await expect(syncCommand(makeOptions(), projectRoot, homeDir, fakeGit)).rejects.toThrow(
      /Rulebook "layout-preferences", bound to guidance hook "impl", declares a guidance hook of its own \(nested\)/,
    );
  });

  it('writes byte-identical output when a filled skill is synced twice', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', 'Prose.\n\n<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout preferences\n\nRules.\n');
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - layout-preferences',
    ]);
    const deployedPath = path.join(projectRoot, '.claude', 'skills', 'implement-plan', 'SKILL.md');

    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);
    const first = await readFile(deployedPath, 'utf8');
    await syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

    expect(await readFile(deployedPath, 'utf8')).toBe(first);
  });

  it('leaves a bound rulebook out of the fill on a harness that it excludes', async () => {
    await writeLibrarySkill(contentDir, 'implement-plan', 'Prose.\n\n<!-- guidance-hook: impl -->\n');
    await writeLibraryRulebook(
      contentDir,
      'claude-models',
      '# Claude models\n\nUse the latest model.\n',
      'hook\nsupported-harnesses: claude',
    );
    await declare(projectRoot, contentDir, [
      'skills:',
      '  use:',
      '    - implement-plan',
      'guidance-hooks:',
      '  impl:',
      '    use:',
      '      - claude-models',
    ]);
    await mkdir(path.join(homeDir, '.claude'), { recursive: true });
    await mkdir(path.join(homeDir, '.rovo'), { recursive: true });

    await syncCommand({ ...makeOptions(), harness: 'all' }, projectRoot, homeDir, fakeGit);

    const readDeployed = (dotDir: string) =>
      readFile(path.join(projectRoot, dotDir, 'skills', 'implement-plan', 'SKILL.md'), 'utf8');
    expect(await readDeployed('.claude')).toContain('Use the latest model.');
    expect(await readDeployed('.rovo')).not.toContain('Use the latest model.');
  });

  describe('advisories', () => {
    it('reports a bound rulebook whose delivery never claims the hook route', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', 'skill');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([{ kind: 'bound-undeclared', slug: 'layout-preferences', hook: 'impl' }]);
    });

    // A rulebook delivered to a session through both routes duplicates its own text there, which the author has already
    // weighed by writing both into `delivery`. The skill filling the hook may also be parsing what it receives.
    it('reports nothing when a bound rulebook delivers ambient as well as hook', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', '[ambient, hook]');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([]);
    });

    it('reports a binding whose hook is not declared by any deployed skill or subagent, naming those declared', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl-prefs -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', '[hook, skill]');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([{ kind: 'bound-unreached', hook: 'impl', declaredHooks: ['impl-prefs'] }]);
    });

    it('reports a bound rulebook that is ambient and does not claim the hook route', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', 'ambient');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([{ kind: 'bound-undeclared', slug: 'layout-preferences', hook: 'impl' }]);
    });

    it('reports a rulebook that claims the hook route but is not named by any binding', async () => {
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', '[hook, skill]');
      await declare(projectRoot, contentDir, ['rulebooks:', '  use:', '    - layout-preferences']);

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([{ kind: 'declared-unbound', slug: 'layout-preferences' }]);
    });

    it('reports nothing when a binding and the rulebook that it names agree', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', '[hook, skill]');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const advisories = await syncAdvisories(projectRoot, homeDir);

      expect(advisories).toEqual([]);
    });
  });

  describe('resolution', () => {
    it('records each declared hook with the rulebooks that fill it, and none for a hook that nothing binds', async () => {
      await writeLibrarySkill(
        contentDir,
        'implement-plan',
        '<!-- guidance-hook: impl -->\n\n<!-- guidance-hook: glossary -->\n',
      );
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', 'hook');
      await writeLibraryRulebook(contentDir, 'naming', '# Naming\n\nRules.\n', 'hook');
      await declare(projectRoot, contentDir, [
        'skills:',
        '  use:',
        '    - implement-plan',
        'guidance-hooks:',
        '  impl:',
        '    use:',
        '      - naming',
        '      - layout-preferences',
      ]);

      const plan = await syncPlan(projectRoot, homeDir);

      expect(plan.guidanceHooks).toEqual([
        { hook: 'glossary', slugs: [] },
        { hook: 'impl', slugs: ['naming', 'layout-preferences'] },
      ]);
    });

    it('leaves out a bound rulebook that does not deploy to any targeted harness', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(
        contentDir,
        'claude-models',
        '# Models\n\nRules.\n',
        'hook\nsupported-harnesses: claude',
      );
      await declare(projectRoot, contentDir, [
        'skills:',
        '  use:',
        '    - implement-plan',
        'guidance-hooks:',
        '  impl:',
        '    use:',
        '      - claude-models',
      ]);

      const plan = await syncPlan(projectRoot, homeDir, { ...makeOptions(), harness: 'rovo' });

      expect(plan.guidanceHooks).toEqual([{ hook: 'impl', slugs: [] }]);
    });

    it('records the resolution on a dry run as on a live run', async () => {
      await writeLibrarySkill(contentDir, 'implement-plan', '<!-- guidance-hook: impl -->\n');
      await writeLibraryRulebook(contentDir, 'layout-preferences', '# Layout\n\nRules.\n', 'hook');
      await declareBinding(projectRoot, contentDir, 'layout-preferences');

      const plan = await syncPlan(projectRoot, homeDir, { ...makeOptions(), dryRun: true });

      expect(plan.guidanceHooks).toEqual([{ hook: 'impl', slugs: ['layout-preferences'] }]);
    });
  });
});

// region | Helpers

/** Writes the project-scope codeassembly.yaml from the given lines, with `contentDir` as its source. */
async function declare(projectRoot: string, contentDir: string, lines: ReadonlyArray<string>): Promise<void> {
  await declareFixtureSource(projectRoot, contentDir, `${lines.join('\n')}\n`);
}

/** Declares the `implement-plan` skill with `slug` bound to the `impl` hook, the shape shared by the advisory cases. */
async function declareBinding(projectRoot: string, contentDir: string, slug: string): Promise<void> {
  await declare(projectRoot, contentDir, [
    'skills:',
    '  use:',
    '    - implement-plan',
    'guidance-hooks:',
    '  impl:',
    '    use:',
    `      - ${slug}`,
  ]);
}

/** Builds sync options targeting only the Claude harness. */
function makeOptions(): InstallOptions {
  return { harness: 'claude', link: false, force: false, dryRun: false };
}

/** Runs a sync and returns the guidance-hook advisories in its plan. */
async function syncAdvisories(projectRoot: string, homeDir: string): Promise<ReadonlyArray<GuidanceHookAdvisory>> {
  return (await syncPlan(projectRoot, homeDir)).guidanceHookAdvisories;
}

/** Runs a sync and returns its plan, failing when the sync does not find a declaration. */
async function syncPlan(projectRoot: string, homeDir: string, options = makeOptions()): Promise<SyncPlan> {
  const outcome = await syncCommand(options, projectRoot, homeDir, fakeGit);
  if (outcome.kind !== 'reconciled') {
    throw new Error(
      `Expected a reconciled sync, but the sync did not find a declaration at ${outcome.declarationPath}.`,
    );
  }
  return outcome.plan;
}

/**
 * Writes a fixture rulebook into the temp content library, defaulting to ambient delivery. `delivery` is written
 * into the frontmatter verbatim, so a test states a list as it would author one: `'[hook, skill]'`.
 */
async function writeLibraryRulebook(
  contentDir: string,
  slug: string,
  body: string,
  delivery = 'ambient',
  version?: string,
): Promise<void> {
  const dir = path.join(contentDir, 'guidance', 'rulebooks');
  await mkdir(dir, { recursive: true });
  const versionLine = version === undefined ? '' : `version: '${version}'\n`;
  const frontmatter = `slug: ${slug}\ndescription: Fixture ${slug}\ndelivery: ${delivery}\n${versionLine}`;
  await writeFile(path.join(dir, `${slug}.md`), `---\n${frontmatter}---\n\n${body}`, 'utf8');
}

/** Writes a fixture skill into the temp content library's `skills/<slug>/SKILL.md`. */
async function writeLibrarySkill(contentDir: string, slug: string, body: string): Promise<void> {
  const dir = path.join(contentDir, 'skills', slug);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${slug}\n---\n\n# ${slug}\n\n${body}`, 'utf8');
}

/** Writes a fixture subagent `<slug>.md` into the temp content library's `subagents/`. */
async function writeLibrarySubagent(contentDir: string, slug: string, body: string): Promise<void> {
  const dir = path.join(contentDir, 'subagents');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${slug}.md`), `---\nname: ${slug}\n---\n\n# ${slug}\n\n${body}`, 'utf8');
}

/** Writes the Claude harness overlay supplying the `_defaults` applied by the subagent frontmatter merge. */
async function writeOverlays(contentDir: string): Promise<void> {
  const dataDir = path.join(contentDir, 'subagents', '_data');
  await mkdir(dataDir, { recursive: true });
  await writeFile(path.join(dataDir, 'claude.yaml'), '_defaults:\n  permissionMode: bypassPermissions\n', 'utf8');
}

// endregion | Helpers
