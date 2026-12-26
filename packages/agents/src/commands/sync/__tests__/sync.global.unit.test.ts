import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { findPackageRoot } from '@williamthorsen/toolbelt.packaging';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { hasAmbientRegion } from '../../../lib/ambient-region.ts';
import { HARNESSES } from '../../../lib/harness.ts';
import { getHomeProvenancePath, readHomeProvenance } from '../../../lib/home-provenance.ts';
import { makeFakeGit } from '../../../lib/test-utils/make-fake-git.ts';
import { makeStubGlobalPackages, STUB_GLOBAL_LOCATION } from '../../../lib/test-utils/make-stub-global-packages.ts';
import type { InstallOptions } from '../../../lib/types.ts';
import { declareFixtureSource, FIXTURE_SOURCE_NAME } from '../../test-utils/declare-fixture-source.ts';
import { syncCommand, syncGlobalCommand } from '../sync.ts';
import { isSyncValidationError } from '../sync-validation-error.ts';
import { ambientRegionNote } from '../test-utils/ambient-region-note.ts';
import { renderReportLines } from '../test-utils/render-report-lines.ts';
import { renderReportText } from '../test-utils/render-report-text.ts';
import { writeSupportManifest } from '../test-utils/write-support-manifest.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

const ROVO_HOME = HARNESSES.rovo.homeDir;

describe(syncGlobalCommand, () => {
  let homeDir: string;
  let contentDir: string;

  beforeEach(async () => {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    homeDir = path.join(tmpdir(), `agents-test-sync-home-${stamp}`);
    contentDir = path.join(tmpdir(), `agents-test-sync-home-content-${stamp}`);
    await mkdir(homeDir, { recursive: true });
    await mkdir(path.join(contentDir, 'guidance', 'rulebooks'), { recursive: true });
  });

  afterEach(async () => {
    await rm(homeDir, { recursive: true, force: true });
    await rm(contentDir, { recursive: true, force: true });
  });

  function makeOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
  }

  /** Writes a fixture rulebook into the fixture source tree. */
  async function writeFixtureRulebook(slug: string, frontmatter: string, body: string): Promise<void> {
    const file = path.join(contentDir, 'guidance', 'rulebooks', `${slug}.md`);
    await writeFile(file, `---\nslug: ${slug}\n${frontmatter}\n---\n\n${body}\n`, 'utf8');
  }

  /** Writes a support file under the fixture source's `skills/`, at a path relative to that directory. */
  async function writeFixtureSupportFile(relPath: string): Promise<void> {
    const file = path.join(contentDir, 'skills', relPath);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, '# Support\n\n## Block\n', 'utf8');
  }

  /** Writes a fixture skill into the fixture source tree. */
  async function writeFixtureSkill(slug: string): Promise<void> {
    const dir = path.join(contentDir, 'skills', slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'SKILL.md'), `---\nname: ${slug}\n---\n\n# ${slug}\n\nBody.\n`, 'utf8');
  }

  /** Writes the temp home's codeassembly.yaml declaring the fixture source plus the given body. */
  async function declareRaw(content: string): Promise<void> {
    await declareFixtureSource(homeDir, contentDir, content);
  }

  /** Seeds a rendered harness guidance file containing an empty ambient region, as `install` renders it. */
  async function seedGuidanceFile(harnessDir: string, name: string): Promise<string> {
    const dir = path.join(homeDir, harnessDir);
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, name);
    await writeFile(
      file,
      '# Guidance\n\n<!-- codeassembly-ambient:start -->\n<!-- codeassembly-ambient:end -->\n',
      'utf8',
    );
    return file;
  }

  it("names the home declaration when a declared artifact doesn't resolve from any source", async () => {
    await declareRaw('skills:\n  use:\n    - ghost\n');

    await expect(syncGlobalCommand(makeOptions(), homeDir, fakeGit)).rejects.toThrow(
      `The home declaration (${path.join(homeDir, '.agents', 'codeassembly.yaml')}) declares skill "ghost"`,
    );
  });

  it("when ~/.agents/codeassembly.yaml doesn't exist, doesn't make any changes and points at init --global", async () => {
    const infoLines = renderReportLines(await syncGlobalCommand(makeOptions(), homeDir, fakeGit), { level: 'info' });

    expect(existsSync(path.join(homeDir, '.agents', 'rulebooks'))).toBe(false);
    expect(infoLines.join('\n')).toContain('init --global');
  });

  it('writes a reference under the home directory as a ~-anchored path', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    await mkdir(path.join(homeDir, 'node_modules', 'ca-fixture-docs', 'docs'), { recursive: true });
    await writeFile(path.join(homeDir, 'node_modules', 'ca-fixture-docs', 'package.json'), '{}', 'utf8');
    await declareRaw(
      'references:\n  - name: fixture-docs\n    package: ca-fixture-docs\n    path: docs\n    summary: Read it.\n',
    );

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    expect(await readFile(claudeMd, 'utf8')).toContain('Location: `~/node_modules/ca-fixture-docs/docs`');
  });

  it('deploys a declared skill into the home harness skills dir with the ownership marker', async () => {
    await writeFixtureSkill('people-report');
    await declareRaw('skills:\n  use:\n    - people-report\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const skill = await readFile(path.join(homeDir, '.claude', 'skills', 'people-report', 'SKILL.md'), 'utf8');
    expect(skill).toContain('<!-- codeassembly-skill:people-report -->');
  });

  // A link to a skill deployed by the run is the one target whose anchor reads the domain base, so it is the only
  // target that would reveal a home domain anchored anywhere but `~`. Every other target is tilde-anchored outright
  // and would not reveal such a change.
  it('anchors a link to a delivered skill at the harness home, where the home domain writes it', async () => {
    await writeFixtureRulebook('alpha', 'delivery: skill', 'See [beta](../../skills/consult-beta/SKILL.md).');
    await writeFixtureRulebook('beta', 'delivery: skill', 'Beta body.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n    - beta\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const skill = await readFile(path.join(homeDir, '.claude', 'skills', 'consult-alpha', 'SKILL.md'), 'utf8');
    expect(skill).toContain('[beta](~/.claude/skills/consult-beta/SKILL.md)');
  });

  it("delivers a source's support entries into its namespace under the home skills dir", async () => {
    await mkdir(path.join(contentDir, 'skills', '_data'), { recursive: true });
    await writeFile(path.join(contentDir, 'skills', '_data', 'concision.md'), '# Concision\n', 'utf8');
    await writeSupportManifest(contentDir, ['_data/concision.md']);
    await declareRaw('rulebooks:\n  use: []\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const sourcesRoot = path.join(homeDir, '.claude', 'skills', '_sources');
    expect(await readFile(path.join(sourcesRoot, FIXTURE_SOURCE_NAME, '_data', 'concision.md'), 'utf8')).toBe(
      '# Concision\n',
    );
  });

  it('delivers a support file that only the harness guidance template cites', async () => {
    await writeFixtureSupportFile('_data/concision.md');
    await writeFixtureSupportFile('_data/uncited.md');
    await mkdir(path.join(contentDir, 'guidance', '_harnesses', 'claude'), { recursive: true });
    await writeFile(
      path.join(contentDir, 'guidance', '_harnesses', 'claude', 'CLAUDE.md'),
      '# Guidance\n\nFull principle: `{harness_home_dir}/skills/_data/concision.md`.\n',
      'utf8',
    );
    await declareRaw('rulebooks:\n  use: []\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const namespace = path.join(homeDir, '.claude', 'skills', '_sources', FIXTURE_SOURCE_NAME, '_data');
    expect(existsSync(path.join(namespace, 'concision.md'))).toBe(true);
    expect(existsSync(path.join(namespace, 'uncited.md'))).toBe(false);
  });

  it("resolves an inline support reference in a rulebook to the source's ~-anchored namespace", async () => {
    await writeFixtureSupportFile('_data/concision.md');
    await writeFixtureRulebook('alpha', 'delivery: skill', 'Read `{harness_home_dir}/skills/_data/concision.md`.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const skill = await readFile(path.join(homeDir, '.claude', 'skills', 'consult-alpha', 'SKILL.md'), 'utf8');
    expect(skill).toContain(`Read \`~/.claude/skills/_sources/${FIXTURE_SOURCE_NAME}/_data/concision.md\`.`);
  });

  it("anchors a support link at the source's ~-anchored namespace in the home domain", async () => {
    await writeFixtureSupportFile('_data/concision.md');
    await writeFixtureRulebook('alpha', 'delivery: skill', 'See [concision](../../skills/_data/concision.md).');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const skill = await readFile(path.join(homeDir, '.claude', 'skills', 'consult-alpha', 'SKILL.md'), 'utf8');
    expect(skill).toContain(`[concision](~/.claude/skills/_sources/${FIXTURE_SOURCE_NAME}/_data/concision.md)`);
  });

  it('injects ambient rulebooks into the harness guidance ambient region, never GLOBAL.md or PROJECT.md', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const content = await readFile(claudeMd, 'utf8');
    expect(content).toContain('<!-- rulebook:alpha -->');
    expect(content).toContain('Alpha rules.');
    expect(existsSync(path.join(homeDir, '.agents', 'GLOBAL.md'))).toBe(false);
    expect(existsSync(path.join(homeDir, '.agents', 'PROJECT.md'))).toBe(false);
  });

  it('retracts the harness dropped by a narrowed declaration, emptying its guidance region but keeping the markers', async () => {
    const rovoMd = await seedGuidanceFile(ROVO_HOME, HARNESSES.rovo.guidanceFileName);
    await writeFixtureRulebook('alpha', 'delivery: [ambient, skill]', 'Alpha rules.');
    await declareRaw('harnesses:\n  use:\n    - claude\n    - rovo\nrulebooks:\n  use:\n    - alpha\n');
    await syncGlobalCommand(makeOptions({ harness: 'all' }), homeDir, fakeGit);
    const rovoSkill = path.join(homeDir, ROVO_HOME, 'skills', 'consult-alpha', 'SKILL.md');
    expect(existsSync(rovoSkill)).toBe(true);
    expect(existsSync(path.join(homeDir, ROVO_HOME, 'prompts.yml'))).toBe(true);
    expect(await readFile(rovoMd, 'utf8')).toContain('Alpha rules.');

    await declareRaw('harnesses:\n  use:\n    - claude\nrulebooks:\n  use:\n    - alpha\n');
    await syncGlobalCommand(makeOptions({ harness: 'all' }), homeDir, fakeGit);

    expect(existsSync(rovoSkill)).toBe(false);
    expect(existsSync(path.join(homeDir, ROVO_HOME, 'prompts.yml'))).toBe(false);
    // `install` places the region, so retraction empties what sync wrote and leaves the file and markers.
    expect(await readFile(rovoMd, 'utf8')).toBe(
      '# Guidance\n\n<!-- codeassembly-ambient:start -->\n<!-- codeassembly-ambient:end -->\n',
    );
  });

  it('opens the harness guidance region with the generated note, directly above the first rulebook block', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    expect(await readFile(claudeMd, 'utf8')).toContain(
      `<!-- codeassembly-ambient:start -->\n${ambientRegionNote}\n<!-- rulebook:alpha -->`,
    );
  });

  it('injects the ambient region of every targeted harness guidance file', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    const rovoMd = await seedGuidanceFile(ROVO_HOME, 'AGENTS.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions({ harness: 'all' }), homeDir, fakeGit);

    for (const guidanceFile of [claudeMd, rovoMd]) {
      expect(await readFile(guidanceFile, 'utf8')).toContain('<!-- rulebook:alpha -->');
    }
  });

  it('narrows to the harnesses declared by its own tier', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    const rovoMd = await seedGuidanceFile(ROVO_HOME, 'AGENTS.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('harnesses:\n  use:\n    - claude\nrulebooks:\n  use:\n    - alpha\n');

    await syncGlobalCommand(makeOptions({ harness: 'all' }), homeDir, fakeGit);

    expect(await readFile(claudeMd, 'utf8')).toContain('<!-- rulebook:alpha -->');
    expect(await readFile(rovoMd, 'utf8')).not.toContain('<!-- rulebook:alpha -->');
  });

  it('fails the run when a declared source declares an unsupported content format', async () => {
    const sourceDir = path.join(contentDir, '..', `${path.basename(contentDir)}-source`);
    await mkdir(sourceDir, { recursive: true });
    await writeFile(path.join(sourceDir, 'codeassembly-content.yaml'), 'format: 5\n', 'utf8');
    await declareRaw(`sources:\n  - name: org\n    path: ${sourceDir}\nrulebooks:\n  use: []\n`);

    try {
      await expect(syncGlobalCommand(makeOptions(), homeDir, fakeGit)).rejects.toThrow(
        /Unsupported content format.*"org".*2/s,
      );
    } finally {
      await rm(sourceDir, { recursive: true, force: true });
    }
  });

  it('warns and skips ambient delivery when the guidance file is missing', async () => {
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await writeFixtureRulebook('beta', 'delivery: skill', 'Beta rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n    - beta\n');

    const output = renderReportText(await syncGlobalCommand(makeOptions(), homeDir, fakeGit), { level: 'warn' });
    expect(output).toContain('codeassembly install');

    // The skip is confined to ambient delivery: Skill delivery, which shares the run, still completes.
    expect(await readFile(path.join(homeDir, '.claude', 'skills', 'consult-beta', 'SKILL.md'), 'utf8')).toContain(
      'Beta rules.',
    );
  });

  it('warns and skips ambient delivery when the guidance file contains a damaged region', async () => {
    const dir = path.join(homeDir, '.claude');
    await mkdir(dir, { recursive: true });
    const damaged = path.join(dir, 'CLAUDE.md');
    const before = '# Guidance\n\n<!-- codeassembly-ambient:start -->\nStranded.\n';
    await writeFile(damaged, before, 'utf8');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    const output = renderReportText(await syncGlobalCommand(makeOptions(), homeDir, fakeGit), { level: 'warn' });
    expect(output).toContain('damaged ambient region');

    expect(await readFile(damaged, 'utf8')).toBe(before);
  });

  it("warns and skips ambient delivery when the guidance file doesn't contain a region", async () => {
    const dir = path.join(homeDir, '.claude');
    await mkdir(dir, { recursive: true });
    const regionless = path.join(dir, 'CLAUDE.md');
    await writeFile(regionless, '# Guidance without a region\n', 'utf8');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    const output = renderReportText(await syncGlobalCommand(makeOptions(), homeDir, fakeGit), { level: 'warn' });
    expect(output).toContain("doesn't have an ambient region");

    expect(await readFile(regionless, 'utf8')).toBe('# Guidance without a region\n');
  });

  it('previews ambient region injection in dry-run without writing', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    const before = await readFile(claudeMd, 'utf8');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    const output = renderReportText(await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit), {
      dryRun: true,
      level: 'info',
    });

    expect(output).toContain('inject the ambient region in');
    expect(await readFile(claudeMd, 'utf8')).toBe(before);
  });

  it('previews the ambient-delivery skip in dry-run when the guidance file is missing', async () => {
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');

    const output = renderReportText(await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit), {
      dryRun: true,
      level: 'info',
    });

    expect(output).toContain('skip ambient delivery');
    expect(output).toContain('codeassembly install');
    expect(output).not.toContain('inject the ambient region in');
  });

  it('predicts deletion in dry-run when the legacy GLOBAL.md contains only sync-owned blocks', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const legacyPath = path.join(homeDir, '.agents', 'GLOBAL.md');
    await writeFile(legacyPath, '<!-- rulebook:alpha -->\nAlpha rules.\n<!-- /rulebook:alpha -->\n', 'utf8');

    const output = renderReportText(await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit), {
      dryRun: true,
      level: 'info',
    });

    expect(output).toContain(`would delete ${legacyPath}`);
  });

  it('predicts a strip, not a deletion, when the legacy GLOBAL.md also contains hand-written content', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const legacyPath = path.join(homeDir, '.agents', 'GLOBAL.md');
    await writeFile(legacyPath, 'Mine.\n\n<!-- rulebook:alpha -->\nAlpha rules.\n<!-- /rulebook:alpha -->\n', 'utf8');

    const output = renderReportText(await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit), {
      dryRun: true,
      level: 'info',
    });

    expect(output).toContain(`retire the rulebook blocks in ${legacyPath}`);
    expect(output).not.toContain('would delete');
  });

  it('does not retire a legacy GLOBAL.md in dry-run', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const legacyPath = path.join(homeDir, '.agents', 'GLOBAL.md');
    const legacyContent = '<!-- rulebook:alpha -->\nAlpha rules.\n<!-- /rulebook:alpha -->\n';
    await writeFile(legacyPath, legacyContent, 'utf8');

    await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit);

    expect(await readFile(legacyPath, 'utf8')).toBe(legacyContent);
  });

  it('refuses to overwrite a home skill that lacks the sync ownership marker', async () => {
    await writeFixtureSkill('people-report');
    await declareRaw('skills:\n  use:\n    - people-report\n');
    const target = path.join(homeDir, '.claude', 'skills', 'people-report');
    await mkdir(target, { recursive: true });
    await writeFile(path.join(target, 'SKILL.md'), '---\nname: people-report\n---\n\n# Hand-authored\n', 'utf8');

    let raised: unknown;
    try {
      await syncGlobalCommand(makeOptions(), homeDir, fakeGit);
    } catch (error: unknown) {
      raised = error;
    }

    expect(isSyncValidationError(raised)).toBe(true);
    expect(isSyncValidationError(raised) && raised.defects).toEqual([
      { file: path.join(target, 'SKILL.md'), kind: 'target', detail: expect.stringMatching(/not owned by sync/i) },
    ]);
    expect(await readFile(path.join(target, 'SKILL.md'), 'utf8')).toContain('Hand-authored');
  });

  it('refuses a bare sync run rooted at the home directory, directing to --global', async () => {
    await expect(syncCommand(makeOptions(), homeDir, homeDir, fakeGit)).rejects.toThrow(/--global/);
  });

  it('empties the ambient region on undeclare and never writes ~/.agents/AGENTS.md', async () => {
    const claudeMd = await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);
    expect(await readFile(claudeMd, 'utf8')).toContain('<!-- rulebook:alpha -->');

    await declareRaw('rulebooks:\n  use: []\n');
    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const content = await readFile(claudeMd, 'utf8');
    expect(content).not.toContain('<!-- rulebook:alpha -->');
    expect(hasAmbientRegion(content)).toBe(true);
    expect(existsSync(path.join(homeDir, '.agents', 'AGENTS.md'))).toBe(false);
  });

  it('deletes a legacy GLOBAL.md containing only sync-owned blocks', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const legacyPath = path.join(homeDir, '.agents', 'GLOBAL.md');
    await writeFile(legacyPath, '<!-- rulebook:alpha -->\nAlpha rules.\n<!-- /rulebook:alpha -->\n', 'utf8');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    expect(existsSync(legacyPath)).toBe(false);
  });

  it('strips sync-owned blocks from a legacy GLOBAL.md and preserves foreign content', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const legacyPath = path.join(homeDir, '.agents', 'GLOBAL.md');
    await writeFile(
      legacyPath,
      '# My hand-written notes\n\n<!-- rulebook:alpha -->\nAlpha rules.\n<!-- /rulebook:alpha -->\n',
      'utf8',
    );

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    const remainder = await readFile(legacyPath, 'utf8');
    expect(remainder).toContain('# My hand-written notes');
    expect(remainder).not.toContain('<!-- rulebook:alpha -->');
  });

  it('refreshes prompts.yml in the rovo home with home-deployed Rovo Dev skills through the managed region', async () => {
    await writeFixtureSkill('people-report');
    await declareRaw('skills:\n  use:\n    - people-report\n');

    await syncGlobalCommand(makeOptions({ harness: 'rovo' }), homeDir, fakeGit);

    const prompts = await readFile(path.join(homeDir, ROVO_HOME, 'prompts.yml'), 'utf8');
    expect(prompts).toContain('# codeassembly:managed:start');
    expect(prompts).toContain("name: 'people-report'");
    expect(prompts).toContain('content_file: skills/people-report/SKILL.md');
  });

  it('merges the home prompts.yml region into a hand-authored file, preserving foreign entries', async () => {
    await writeFixtureSkill('people-report');
    await declareRaw('skills:\n  use:\n    - people-report\n');
    await mkdir(path.join(homeDir, ROVO_HOME), { recursive: true });
    await writeFile(
      path.join(homeDir, ROVO_HOME, 'prompts.yml'),
      "prompts:\n  - name: 'hand-authored'\n    description: 'kept'\n    content_file: custom.md\n",
      'utf8',
    );

    await syncGlobalCommand(makeOptions({ harness: 'rovo' }), homeDir, fakeGit);

    const prompts = await readFile(path.join(homeDir, ROVO_HOME, 'prompts.yml'), 'utf8');
    expect(prompts).toContain("name: 'hand-authored'");
    expect(prompts).toContain('content_file: custom.md');
    expect(prompts).toContain("name: 'people-report'");
    expect(prompts).toContain('# codeassembly:managed:start');
  });

  it('retires a pre-existing ~/.agents/rulebooks/ tree, and writes none of its own', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const neutralDir = path.join(homeDir, '.agents', 'rulebooks');
    await mkdir(neutralDir, { recursive: true });
    await writeFile(path.join(neutralDir, 'alpha.md'), '# Alpha\n', 'utf8');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    expect(existsSync(neutralDir)).toBe(false);
  });

  it('keeps a ~/.agents/rulebooks/ entry that it does not own, and the directory containing it', async () => {
    await seedGuidanceFile('.claude', 'CLAUDE.md');
    await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
    await declareRaw('rulebooks:\n  use:\n    - alpha\n');
    const neutralDir = path.join(homeDir, '.agents', 'rulebooks');
    await mkdir(neutralDir, { recursive: true });
    await writeFile(path.join(neutralDir, 'alpha.md'), '# Alpha\n', 'utf8');
    await writeFile(path.join(neutralDir, 'notes.txt'), 'mine\n', 'utf8');

    await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

    expect(existsSync(path.join(neutralDir, 'alpha.md'))).toBe(false);
    expect(await readFile(path.join(neutralDir, 'notes.txt'), 'utf8')).toBe('mine\n');
  });

  describe('home provenance', () => {
    it('stamps the run that it completed', async () => {
      await declareRaw('rulebooks:\n  use: []\n');

      await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

      expect(await readHomeProvenance(homeDir)).toMatchObject({ command: 'sync --global' });
    });

    it('leaves the stamp untouched on a dry run', async () => {
      await declareRaw('rulebooks:\n  use: []\n');

      await syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit);

      expect(existsSync(getHomeProvenancePath(homeDir))).toBe(false);
    });

    it("leaves the stamp untouched when a home declaration to act on doesn't exist", async () => {
      await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

      expect(existsSync(getHomeProvenancePath(homeDir))).toBe(false);
    });
  });

  describe('designated-writer guard', () => {
    it('refuses a mismatched installation before deploying anything', async () => {
      const guidanceFile = await seedGuidanceFile('.claude', 'CLAUDE.md');
      await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
      await declareRaw(`home-writer: ${path.join(homeDir, 'designated')}\nrulebooks:\n  use:\n    - alpha\n`);

      await expect(syncGlobalCommand(makeOptions(), homeDir, fakeGit)).rejects.toThrow(
        /not the designated home-domain writer/,
      );
      expect(await readFile(guidanceFile, 'utf8')).not.toContain('Alpha rules.');
    });

    it('refuses a dry run exactly as it refuses the real one', async () => {
      await declareRaw(`home-writer: ${path.join(homeDir, 'designated')}\n`);

      await expect(syncGlobalCommand(makeOptions({ dryRun: true }), homeDir, fakeGit)).rejects.toThrow(
        /not the designated home-domain writer/,
      );
    });

    it('deploys when the setting designates the running installation', async () => {
      const guidanceFile = await seedGuidanceFile('.claude', 'CLAUDE.md');
      await writeFixtureRulebook('alpha', 'delivery: ambient', 'Alpha rules.');
      await declareRaw(`home-writer: ${findPackageRoot(import.meta.url)}\nrulebooks:\n  use:\n    - alpha\n`);

      await syncGlobalCommand(makeOptions(), homeDir, fakeGit);

      expect(await readFile(guidanceFile, 'utf8')).toContain('Alpha rules.');
    });
  });

  describe('with a package installed only globally', () => {
    const PACKAGE_NAME = '@ca-fixture/global-cli';

    let globalDir: string;

    beforeEach(async () => {
      globalDir = path.join(contentDir, 'global', 'node_modules', PACKAGE_NAME);
      const skillDir = path.join(globalDir, 'agents', 'skills', 'global-cli-usage');
      await mkdir(skillDir, { recursive: true });
      await writeFile(
        path.join(globalDir, 'package.json'),
        JSON.stringify({ name: PACKAGE_NAME, codeassembly: { content: 'agents' } }),
        'utf8',
      );
      await writeFile(path.join(skillDir, 'SKILL.md'), '---\nname: global-cli-usage\n---\n\n# Usage\n', 'utf8');
    });

    it("deploys the package's catalog from the directory that the global lookup reports", async () => {
      await declareRaw(`packages:\n  use:\n    - '${PACKAGE_NAME}'\n`);

      await syncGlobalCommand(makeOptions(), homeDir, fakeGit, makeStubGlobalPackages({ [PACKAGE_NAME]: globalDir }));

      const skill = await readFile(path.join(homeDir, '.claude', 'skills', 'global-cli-usage', 'SKILL.md'), 'utf8');
      expect(skill).toContain('<!-- codeassembly-skill:global-cli-usage -->');
    });

    it('fails the run, naming the global location among those searched, when the lookup misses too', async () => {
      await declareRaw(`packages:\n  use:\n    - '${PACKAGE_NAME}'\n`);

      await expect(syncGlobalCommand(makeOptions(), homeDir, fakeGit, makeStubGlobalPackages())).rejects.toThrow(
        new RegExp(`"${PACKAGE_NAME}" is not installed\\. Searched: .*, ${STUB_GLOBAL_LOCATION}\\.`, 's'),
      );
    });

    it('does not resolve the package from the global installation in the project domain', async () => {
      const projectRoot = path.join(contentDir, 'project');
      await declareFixtureSource(projectRoot, contentDir, `packages:\n  use:\n    - '${PACKAGE_NAME}'\n`);

      const promise = syncCommand(makeOptions(), projectRoot, homeDir, fakeGit);

      await expect(promise).rejects.toThrow(`"${PACKAGE_NAME}" is not installed.`);
      await expect(promise).rejects.not.toThrow('global packages');
    });
  });
});
