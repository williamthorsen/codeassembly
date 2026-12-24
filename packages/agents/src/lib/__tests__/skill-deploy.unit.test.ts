import { existsSync, statSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createSourceResolver } from '../content-sources.ts';
import { expandIncludes } from '../directive-expander.ts';
import {
  homeAnchor,
  rewriteMarkdownPaths,
  rewriteTemplateVariables,
  type TemplateVariables,
} from '../path-rewriter.ts';
import { deploySkill, resolveDeclaredSkill } from '../skill-deploy.ts';
import type { SkillDeployContext } from '../skill-transform.ts';
import { rewriteToolNames } from '../tool-name-rewriter.ts';

const TEMPLATE_VARIABLES: TemplateVariables = {
  guidanceFileName: 'CLAUDE.md',
  harnessId: 'claude',
  homeDir: '.claude',
};

describe(deploySkill, () => {
  let librarySkillsDir: string;
  let destParent: string;

  beforeEach(async () => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    librarySkillsDir = path.join(tmpdir(), `agents-test-sd-lib-${stamp}`);
    destParent = path.join(tmpdir(), `agents-test-sd-dest-${stamp}`);
    await mkdir(destParent, { recursive: true });
  });

  afterEach(async () => {
    await rm(librarySkillsDir, { recursive: true, force: true });
    await rm(destParent, { recursive: true, force: true });
  });

  it('writes the SKILL.md with the ownership marker into the destination', async () => {
    await writeLibrarySkill('people-report', { 'SKILL.md': '---\nname: people-report\n---\n\n# People report\n' });
    const destDir = path.join(destParent, 'people-report');

    await deploySkill(resolvedSkill('people-report'), destDir, context());

    const deployed = await readFile(path.join(destDir, 'SKILL.md'), 'utf8');
    expect(deployed).toContain('<!-- codeassembly-skill:people-report -->');
    expect(deployed).toContain('# People report');
  });

  it('strips the build-only harnesses directive from the deployed SKILL.md', async () => {
    await writeLibrarySkill('rovo-only', {
      'SKILL.md': '---\nname: rovo-only\nsupported-harnesses: [rovo]\n---\n\n# Rovo only\n',
    });
    const destDir = path.join(destParent, 'rovo-only');

    await deploySkill(resolvedSkill('rovo-only'), destDir, context());

    const deployed = await readFile(path.join(destDir, 'SKILL.md'), 'utf8');
    expect(deployed).not.toContain('supported-harnesses:');
    expect(deployed).toContain('name: rovo-only');
    expect(deployed).toContain('# Rovo only');
  });

  it('strips the source-only `dependencies:` block from the deployed SKILL.md', async () => {
    await writeLibrarySkill('with-deps', {
      'SKILL.md': '---\nname: with-deps\ndependencies:\n  skills:\n    - save-artifact\n---\n\n# With deps\n',
    });
    const destDir = path.join(destParent, 'with-deps');

    await deploySkill(resolvedSkill('with-deps'), destDir, context());

    const deployed = await readFile(path.join(destDir, 'SKILL.md'), 'utf8');
    expect(deployed).not.toContain('dependencies:');
    expect(deployed).not.toContain('save-artifact');
    expect(deployed).toContain('name: with-deps');
  });

  it('re-deploys an unchanged skill without rewriting SKILL.md', async () => {
    await writeLibrarySkill('people-report', { 'SKILL.md': '---\nname: people-report\n---\n\n# People report\n' });
    const destDir = path.join(destParent, 'people-report');
    await deploySkill(resolvedSkill('people-report'), destDir, context());
    const firstMtime = statSync(path.join(destDir, 'SKILL.md')).mtimeMs;

    await deploySkill(resolvedSkill('people-report'), destDir, context());

    expect(statSync(path.join(destDir, 'SKILL.md')).mtimeMs).toBe(firstMtime);
  });

  it('mirrors auxiliary assets verbatim and marks only the root SKILL.md', async () => {
    await writeLibrarySkill('multi', {
      'SKILL.md': '---\nname: multi\n---\n\n# Multi\n',
      'reference.md': '# Reference\n',
      'data/table.csv': 'a,b\n1,2\n',
    });
    const destDir = path.join(destParent, 'multi');

    await deploySkill(resolvedSkill('multi'), destDir, context());

    expect(await readFile(path.join(destDir, 'reference.md'), 'utf8')).toBe('# Reference\n');
    expect(await readFile(path.join(destDir, 'data', 'table.csv'), 'utf8')).toBe('a,b\n1,2\n');
    expect(await readFile(path.join(destDir, 'reference.md'), 'utf8')).not.toContain('codeassembly-skill');
  });

  it('removes a destination file that the source no longer contains on re-deploy', async () => {
    await writeLibrarySkill('multi', { 'SKILL.md': '---\nname: multi\n---\n\n# Multi\n', 'stale.md': 'old\n' });
    const destDir = path.join(destParent, 'multi');
    await deploySkill(resolvedSkill('multi'), destDir, context());
    expect(existsSync(path.join(destDir, 'stale.md'))).toBe(true);

    await rm(path.join(librarySkillsDir, 'multi', 'stale.md'));
    await deploySkill(resolvedSkill('multi'), destDir, context());

    expect(existsSync(path.join(destDir, 'stale.md'))).toBe(false);
    expect(existsSync(path.join(destDir, 'SKILL.md'))).toBe(true);
  });

  it('expands includes and rewrites tool placeholders and bare-relative links in deployed .md files', async () => {
    await writeLibrarySkill('demo', {
      'SKILL.md':
        '---\nname: demo\n---\n\n<!-- include: _partials/frag.md / -->\n\nUse {tool:Read}. See [guide](./reference/guide.md).\n',
      '_partials/frag.md': 'Shared fragment.\n',
      'reference/guide.md': 'Back to [home](../SKILL.md). Run `{harness_home_dir}/x`.\n',
    });
    const destDir = path.join(destParent, 'demo');

    await deploySkill(resolvedSkill('demo'), destDir, context());

    const skillMd = await readFile(path.join(destDir, 'SKILL.md'), 'utf8');
    expect(skillMd).toContain('Shared fragment.');
    expect(skillMd).toContain('Use Read.');
    expect(skillMd).toContain('[guide](~/.claude/skills/demo/reference/guide.md)');
    expect(skillMd).not.toContain('{tool:Read}');
    const guide = await readFile(path.join(destDir, 'reference', 'guide.md'), 'utf8');
    expect(guide).toContain('[home](~/.claude/skills/demo/SKILL.md)');
    expect(guide).toContain('~/.claude/x');
    // The partial is an include target, never deployed.
    expect(existsSync(path.join(destDir, '_partials'))).toBe(false);
  });

  it('deploys the same body that install composes from the shared transform steps, markers aside', async () => {
    await writeLibrarySkill('demo', {
      'SKILL.md':
        '---\nname: demo\n---\n\nUse {tool:Read}. See [guide](./reference/guide.md). Run `{harness_home_dir}/x`.\n',
      'reference/guide.md': '# Guide\n',
    });
    const destDir = path.join(destParent, 'demo');

    await deploySkill(resolvedSkill('demo'), destDir, context());

    // Recompose install's pipeline for SKILL.md independently: expand → tools → markdown paths → template vars.
    const expanded = await expandIncludes(path.join(librarySkillsDir, 'demo', 'SKILL.md'), librarySkillsDir);
    const tooled = rewriteToolNames(expanded, 'claude', 'demo/SKILL.md');
    const pathed = rewriteMarkdownPaths(tooled, 'demo/SKILL.md', homeAnchor('.claude/skills'));
    const expected = rewriteTemplateVariables(pathed, TEMPLATE_VARIABLES);

    const deployed = await readFile(path.join(destDir, 'SKILL.md'), 'utf8');
    const withoutMarker = deployed
      .split('\n')
      .filter((line) => !line.includes('codeassembly-skill:'))
      .join('\n');
    expect(withoutMarker).toBe(expected);
  });

  // region | Helpers

  /** Builds a deploy context targeting the Claude harness. */
  function context(): SkillDeployContext {
    return {
      anchor: homeAnchor('.claude/skills'),
      guidanceFileName: 'CLAUDE.md',
      homeDir: '.claude',
      harnessId: 'claude',
      skillSigil: '/',
      subagentSigil: '',
    };
  }

  /** Writes a library skill directory from a map of relative file paths to contents. */
  async function writeLibrarySkill(slug: string, files: Record<string, string>): Promise<void> {
    for (const [relPath, content] of Object.entries(files)) {
      const full = path.join(librarySkillsDir, slug, relPath);
      await mkdir(path.dirname(full), { recursive: true });
      await writeFile(full, content, 'utf8');
    }
  }

  /** Builds a ResolvedSkill without the deploy-field check, so that deploySkill tests can use minimal fixtures. */
  function resolvedSkill(slug: string): { slug: string; srcDir: string; contentRoot: string; source: string } {
    return { slug, srcDir: path.join(librarySkillsDir, slug), contentRoot: librarySkillsDir, source: 'codeassembly' };
  }

  // endregion | Helpers
});

describe(resolveDeclaredSkill, () => {
  let contentDir: string;

  beforeEach(() => {
    contentDir = path.join(tmpdir(), `agents-test-sd-lib-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  });

  afterEach(async () => {
    await rm(contentDir, { recursive: true, force: true });
  });

  /** Writes a library skill `skills/<slug>/SKILL.md`, optionally inserting extra frontmatter lines after `name:`. */
  async function writeLibrarySkill(slug: string, extraFrontmatter = ''): Promise<void> {
    const dir = path.join(contentDir, 'skills', slug);
    await mkdir(dir, { recursive: true });
    const frontmatter = extraFrontmatter === '' ? `name: ${slug}` : `name: ${slug}\n${extraFrontmatter}`;
    await writeFile(path.join(dir, 'SKILL.md'), `---\n${frontmatter}\n---\n\n# ${slug}\n\nBody.\n`, 'utf8');
  }

  it('resolves a declared skill to its slug, source directory, and content root', async () => {
    await writeLibrarySkill('people-report');

    const resolved = await resolveDeclaredSkill(
      'people-report',
      createSourceResolver([{ name: 'codeassembly', dir: contentDir }]),
    );

    expect(resolved.slug).toBe('people-report');
    expect(resolved.srcDir).toBe(path.join(contentDir, 'skills', 'people-report'));
    expect(resolved.contentRoot).toBe(contentDir);
    expect(resolved.source).toBe('codeassembly');
  });

  it('returns the declared source name when the skill resolves from a source', async () => {
    const sourceDir = path.join(contentDir, 'org');
    const dir = path.join(sourceDir, 'skills', 'people-report');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'SKILL.md'), '---\nname: people-report\n---\n\n# people-report\n', 'utf8');

    const resolved = await resolveDeclaredSkill(
      'people-report',
      createSourceResolver([{ name: 'org', dir: sourceDir }]),
    );

    expect(resolved.source).toBe('org');
    expect(resolved.contentRoot).toBe(sourceDir);
  });

  it('reads the delegate that the frontmatter declares', async () => {
    await writeLibrarySkill('create-gh-pr', 'delegate:\n  slot: pr-create\n  platform: github');

    const resolved = await resolveDeclaredSkill(
      'create-gh-pr',
      createSourceResolver([{ name: 'codeassembly', dir: contentDir }]),
    );

    expect(resolved.delegate).toEqual({ slot: 'pr-create', platform: 'github' });
  });

  it('leaves the target harnesses undefined when the frontmatter does not contain a `supported-harnesses:` field', async () => {
    await writeLibrarySkill('people-report');

    const resolved = await resolveDeclaredSkill(
      'people-report',
      createSourceResolver([{ name: 'codeassembly', dir: contentDir }]),
    );

    expect(resolved.targetHarnesses).toBeUndefined();
  });

  it('reads a list-valued `supported-harnesses:` field into the target set', async () => {
    await writeLibrarySkill('brainstorming', 'supported-harnesses: [rovo]');

    const resolved = await resolveDeclaredSkill(
      'brainstorming',
      createSourceResolver([{ name: 'codeassembly', dir: contentDir }]),
    );

    expect(resolved.targetHarnesses).toEqual(['rovo']);
  });

  it('normalizes a scalar `supported-harnesses:` field into a single-element target set', async () => {
    await writeLibrarySkill('review-permissions', 'supported-harnesses: claude');

    const resolved = await resolveDeclaredSkill(
      'review-permissions',
      createSourceResolver([{ name: 'codeassembly', dir: contentDir }]),
    );

    expect(resolved.targetHarnesses).toEqual(['claude']);
  });

  it('throws naming the slug and the bad id when `supported-harnesses:` lists an unknown harness', async () => {
    await writeLibrarySkill('exotic', 'supported-harnesses: [codex]');

    await expect(
      resolveDeclaredSkill('exotic', createSourceResolver([{ name: 'codeassembly', dir: contentDir }])),
    ).rejects.toThrow(/exotic.*codex/s);
  });

  it('throws an error naming the slug and every location searched when the skill resolves nowhere', async () => {
    await expect(
      resolveDeclaredSkill('ghost', createSourceResolver([{ name: 'codeassembly', dir: contentDir }])),
    ).rejects.toThrow(/ghost/);
  });
});
