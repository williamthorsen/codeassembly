import { existsSync, lstatSync } from 'node:fs';
import { mkdir, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { captureStdio } from '@williamthorsen/toolbelt.testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { extractAmbientRegionContent, hasAmbientRegion, injectAmbientRegion } from '../../lib/ambient-region.ts';
import { ALL_HARNESS_IDS, HARNESSES } from '../../lib/harness.ts';
import { computeContentHash, getManifestPath, readManifest } from '../../lib/manifest.ts';
import { makeFakeGit } from '../../lib/test-utils/make-fake-git.ts';
import type { InstallOptions } from '../../lib/types.ts';
import { installCommand } from '../install.ts';
import { statusCommand } from '../status.ts';
import { buildContentTree } from '../test-utils/build-content-tree.ts';
import { declareFixtureSource } from '../test-utils/declare-fixture-source.ts';
import { uninstallCommand } from '../uninstall.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

const ROVO_HOME = HARNESSES.rovo.homeDir;

describe('guidance installation', () => {
  let tempDir: string;
  let contentDir: string;

  beforeEach(async () => {
    tempDir = path.join(tmpdir(), `agents-test-guidance-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    contentDir = path.join(tempDir, 'content');
    await mkdir(tempDir, { recursive: true });
    await buildContentTree(contentDir);
    await declareFixtureSource(tempDir, contentDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function makeOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
  }

  async function setupClaudeHome(): Promise<string> {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    return claudeHome;
  }

  async function setupRovoHome(): Promise<string> {
    const rovoHome = path.join(tempDir, ROVO_HOME);
    await mkdir(path.join(rovoHome, 'skills'), { recursive: true });
    await mkdir(path.join(rovoHome, 'subagents'), { recursive: true });
    return rovoHome;
  }

  /**
   * Recreates what a previous version left behind: a `~/.agents/AGENTS.md` and the `shared` manifest tier tracking it.
   * `contentOnDisk` writes different bytes than the tracked hash records, which is how a hand-modified copy is staged;
   * `linked` stages the entry as a `--link` symlink, which drift detection reads as current whatever its target
   * contains.
   */
  async function seedRetiredSharedGuidance(
    options: { contentOnDisk?: string; linked?: boolean } = {},
  ): Promise<string> {
    const deployed = '# Retired shared guidance\n';
    const retiredPath = path.join(tempDir, '.agents', 'AGENTS.md');
    await mkdir(path.dirname(retiredPath), { recursive: true });
    await writeFile(retiredPath, deployed, 'utf8');
    const contentHash = await computeContentHash(retiredPath);
    if (options.contentOnDisk !== undefined) {
      await writeFile(retiredPath, options.contentOnDisk, 'utf8');
    }
    if (options.linked === true) {
      const sourcePath = path.join(tempDir, 'source', 'AGENTS.md');
      await mkdir(path.dirname(sourcePath), { recursive: true });
      await writeFile(sourcePath, deployed, 'utf8');
      await rm(retiredPath);
      await symlink(sourcePath, retiredPath);
    }

    const manifestPath = getManifestPath(tempDir);
    await mkdir(path.dirname(manifestPath), { recursive: true });
    await writeFile(
      manifestPath,
      JSON.stringify({
        schemaVersion: 2,
        shared: {
          version: '0.0.0',
          installedAt: '2026-01-01T00:00:00.000Z',
          entries: [{ relativePath: 'AGENTS.md', contentHash, linked: options.linked === true }],
        },
        harnesses: {},
      }) + '\n',
      'utf8',
    );
    return retiredPath;
  }

  describe('retired shared guidance', () => {
    it('deploys nothing to ~/.agents/ beside the declaration', async () => {
      await setupClaudeHome();

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(await readdir(path.join(tempDir, '.agents'))).toEqual(['codeassembly.yaml']);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it('removes a tracked copy deployed by a previous version', async () => {
      await setupClaudeHome();
      const retiredPath = await seedRetiredSharedGuidance();

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(existsSync(retiredPath)).toBe(false);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it("removes a tracked copy when the harness home directories don't exist", async () => {
      const retiredPath = await seedRetiredSharedGuidance();

      await installCommand(makeOptions({ harness: 'all' }), tempDir, fakeGit);

      expect(existsSync(retiredPath)).toBe(false);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it("removes a tracked symlink, which doesn't contain any content to preserve", async () => {
      await setupClaudeHome();
      const retiredPath = await seedRetiredSharedGuidance({ linked: true });

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(existsSync(retiredPath)).toBe(false);
    });

    it('preserves a tracked copy containing hand-written content, and stops tracking it', async () => {
      await setupClaudeHome();
      const handWritten = '# Retired\n\nMy own notes.\n';
      const retiredPath = await seedRetiredSharedGuidance({ contentOnDisk: handWritten });

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(await readFile(retiredPath, 'utf8')).toBe(handWritten);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it('leaves untouched a copy that this CLI never deployed', async () => {
      await setupClaudeHome();
      const foreignPath = path.join(tempDir, '.agents', 'AGENTS.md');
      await mkdir(path.dirname(foreignPath), { recursive: true });
      await writeFile(foreignPath, '# Not ours\n', 'utf8');

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(await readFile(foreignPath, 'utf8')).toBe('# Not ours\n');
    });

    it('predicts the removal in dry-run mode without writing', async () => {
      await setupClaudeHome();
      const retiredPath = await seedRetiredSharedGuidance();

      using stdio = captureStdio({ includeConsole: true });
      await installCommand(makeOptions({ dryRun: true }), tempDir, fakeGit);

      expect(stdio.stdout).toContain('Would remove stale item: AGENTS.md');
      expect(existsSync(retiredPath)).toBe(true);
    });
  });

  describe('retired shared guidance on uninstall', () => {
    it('removes a tracked copy', async () => {
      await setupClaudeHome();
      const retiredPath = await seedRetiredSharedGuidance();

      await uninstallCommand({ harness: 'claude', force: false }, tempDir);

      expect(existsSync(retiredPath)).toBe(false);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it("removes a tracked copy when the harness home directories don't exist", async () => {
      const retiredPath = await seedRetiredSharedGuidance();

      await uninstallCommand({ harness: 'all', force: false }, tempDir);

      expect(existsSync(retiredPath)).toBe(false);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it('preserves a tracked copy containing hand-written content', async () => {
      await setupClaudeHome();
      const handWritten = '# Retired\n\nMy own notes.\n';
      const retiredPath = await seedRetiredSharedGuidance({ contentOnDisk: handWritten });

      await uninstallCommand({ harness: 'claude', force: false }, tempDir);

      expect(await readFile(retiredPath, 'utf8')).toBe(handWritten);
      expect((await readManifest(getManifestPath(tempDir))).manifest.shared).toBeUndefined();
    });

    it('removes a tracked copy containing hand-written content with --force', async () => {
      await setupClaudeHome();
      const retiredPath = await seedRetiredSharedGuidance({ contentOnDisk: '# Retired\n\nMy own notes.\n' });

      await uninstallCommand({ harness: 'claude', force: true }, tempDir);

      expect(existsSync(retiredPath)).toBe(false);
    });

    it('leaves untouched a copy that this CLI never deployed', async () => {
      await setupClaudeHome();
      const foreignPath = path.join(tempDir, '.agents', 'AGENTS.md');
      await mkdir(path.dirname(foreignPath), { recursive: true });
      await writeFile(foreignPath, '# Not ours\n', 'utf8');

      await uninstallCommand({ harness: 'claude', force: false }, tempDir);

      expect(await readFile(foreignPath, 'utf8')).toBe('# Not ours\n');
    });
  });

  describe('harness-specific guidance', () => {
    it('installs for each harness the guidance file supplied by its own content directory', async () => {
      for (const harnessId of ALL_HARNESS_IDS) {
        await mkdir(path.join(tempDir, HARNESSES[harnessId].homeDir), { recursive: true });
      }

      await installCommand(makeOptions({ harness: 'all' }), tempDir, fakeGit);

      for (const harnessId of ALL_HARNESS_IDS) {
        const { homeDir, guidanceFileName } = HARNESSES[harnessId];
        const guidancePath = path.join(tempDir, homeDir, guidanceFileName);
        expect(existsSync(guidancePath), `missing ${homeDir}/${guidanceFileName}`).toBe(true);
      }
    });

    it('installs CLAUDE.md to ~/.claude/ for claude harness with includes expanded', async () => {
      const claudeHome = await setupClaudeHome();

      await installCommand(makeOptions({ harness: 'claude' }), tempDir, fakeGit);

      const claudeMd = path.join(claudeHome, 'CLAUDE.md');
      expect(existsSync(claudeMd)).toBe(true);
      const content = await readFile(claudeMd, 'utf8');
      expect(content).toContain('# Fixture shared guidance'); // inlined from the shared include
      expect(content).not.toContain('<!-- include:');
    });

    it('installs AGENTS.md and standalone guidance to the rovo home', async () => {
      const rovoHome = await setupRovoHome();

      await installCommand(makeOptions({ harness: 'rovo' }), tempDir, fakeGit);

      const rovoAgentsMd = path.join(rovoHome, 'AGENTS.md');
      expect(existsSync(rovoAgentsMd)).toBe(true);
      const content = await readFile(rovoAgentsMd, 'utf8');
      expect(content).toContain('# Fixture shared guidance');
      expect(content).not.toContain('<!-- include:');

      // The standalone guidance file is installed separately from being inlined into AGENTS.md.
      const standalone = path.join(rovoHome, 'codeassembly-guidance.md');
      expect(existsSync(standalone)).toBe(true);
      expect(await readFile(standalone, 'utf8')).toContain('## Fixture interaction');
    });

    it('inlines shared and harness-specific content into rovo AGENTS.md in source order', async () => {
      const rovoHome = await setupRovoHome();

      await installCommand(makeOptions({ harness: 'rovo' }), tempDir, fakeGit);

      const content = await readFile(path.join(rovoHome, 'AGENTS.md'), 'utf8');
      const sharedIndex = content.indexOf('# Fixture shared guidance');
      const harnessIndex = content.indexOf('## Fixture interaction');
      expect(sharedIndex).toBeGreaterThanOrEqual(0);
      expect(harnessIndex).toBeGreaterThan(sharedIndex);
    });

    it('renders an empty ambient region into the guidance file of each harness', async () => {
      const claudeHome = await setupClaudeHome();
      const rovoHome = await setupRovoHome();

      await installCommand(makeOptions({ harness: 'all' }), tempDir, fakeGit);

      for (const guidancePath of [path.join(claudeHome, 'CLAUDE.md'), path.join(rovoHome, 'AGENTS.md')]) {
        const content = await readFile(guidancePath, 'utf8');
        expect(hasAmbientRegion(content)).toBe(true);
        expect(extractAmbientRegionContent(content)).toBe('');
      }
    });

    it('tracks harness guidance in harness manifest entries', async () => {
      await setupClaudeHome();

      await installCommand(makeOptions({ harness: 'claude' }), tempDir, fakeGit);

      const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
      const entry = manifest.harnesses.claude?.entries.find((e) => e.relativePath === 'CLAUDE.md');
      expect(entry?.contentHash).toMatch(/^sha256:/);
    });

    it('copies harness guidance (never symlinks) even in link mode', async () => {
      const claudeHome = await setupClaudeHome();

      await installCommand(makeOptions({ harness: 'claude', link: true }), tempDir, fakeGit);

      // Harness guidance must be copied so that install-time path rewriting takes effect; a symlink would expose
      // unrewritten source content to agents.
      const stats = lstatSync(path.join(claudeHome, 'CLAUDE.md'));
      expect(stats.isSymbolicLink()).toBe(false);
      expect(stats.isFile()).toBe(true);

      const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
      expect(manifest.harnesses.claude?.entries.find((e) => e.relativePath === 'CLAUDE.md')?.linked).toBe(false);
    });
  });

  describe('ambient region preservation', () => {
    const AMBIENT_BODY = '<!-- rulebook:writing-prefs -->\nNo em-dashes.\n<!-- /rulebook:writing-prefs -->';
    const AMBIENT_NOTE =
      '<!-- Generated by `codeassembly sync` from the rulebooks named below. Edits inside this region are overwritten. -->';
    /** The whole region content written by a `sync --global` run: the generated note above the rulebook blocks. */
    const AMBIENT_REGION_CONTENT = `${AMBIENT_NOTE}\n${AMBIENT_BODY}`;

    /** Fills the installed file's ambient region as a `sync --global` run would. */
    async function fillAmbientRegion(guidancePath: string): Promise<void> {
      await writeFile(
        guidancePath,
        injectAmbientRegion(await readFile(guidancePath, 'utf8'), AMBIENT_REGION_CONTENT),
        'utf8',
      );
    }

    it('splices sync-written region content into a re-rendered guidance file', async () => {
      const claudeHome = await setupClaudeHome();
      await installCommand(makeOptions(), tempDir, fakeGit);
      const claudeMd = path.join(claudeHome, 'CLAUDE.md');
      await fillAmbientRegion(claudeMd);

      // A changed template forces a genuine re-render, so preservation is exercised as a splice, not as a skip.
      await buildContentTree(contentDir, {
        harnessGuidance: {
          claude: {
            'CLAUDE.md': [
              'Fixture claude preamble v2.',
              '',
              '<!-- codeassembly-ambient:start -->',
              '<!-- codeassembly-ambient:end -->',
              '',
            ].join('\n'),
          },
        },
      });
      await installCommand(makeOptions(), tempDir, fakeGit);

      const content = await readFile(claudeMd, 'utf8');
      expect(content).toContain('Fixture claude preamble v2.');
      expect(extractAmbientRegionContent(content)).toBe(AMBIENT_REGION_CONTENT);
    });

    // The note is in the region body rather than in `renderRegion`, so that `extractAmbientRegionContent` returns
    // it and the splice puts back what it took out. A note added by the wrapper instead would survive extraction and
    // be prepended a second time on re-injection.
    it('preserves exactly one copy of a note in the region body through a re-render', async () => {
      const claudeHome = await setupClaudeHome();
      await installCommand(makeOptions(), tempDir, fakeGit);
      const claudeMd = path.join(claudeHome, 'CLAUDE.md');
      await fillAmbientRegion(claudeMd);

      await buildContentTree(contentDir, {
        harnessGuidance: {
          claude: {
            'CLAUDE.md': [
              'Fixture claude preamble v3.',
              '',
              '<!-- codeassembly-ambient:start -->',
              '<!-- codeassembly-ambient:end -->',
              '',
            ].join('\n'),
          },
        },
      });
      await installCommand(makeOptions(), tempDir, fakeGit);

      const content = await readFile(claudeMd, 'utf8');
      const noteCount = content.split(AMBIENT_NOTE).length - 1;
      expect(noteCount).toBe(1);
      expect(extractAmbientRegionContent(content)).toBe(AMBIENT_REGION_CONTENT);
    });

    it('does not report sync-written region content as drift', async () => {
      const claudeHome = await setupClaudeHome();
      await installCommand(makeOptions(), tempDir, fakeGit);
      const claudeMd = path.join(claudeHome, 'CLAUDE.md');
      await fillAmbientRegion(claudeMd);

      using stdio = captureStdio({ includeConsole: true });
      await statusCommand({ harness: 'claude' }, tempDir);

      expect(stdio.stdout).not.toContain('modified: CLAUDE.md');
    });

    it('still reports a hand edit outside the region as drift', async () => {
      const claudeHome = await setupClaudeHome();
      await installCommand(makeOptions(), tempDir, fakeGit);
      const claudeMd = path.join(claudeHome, 'CLAUDE.md');
      const modified = (await readFile(claudeMd, 'utf8')) + '\n<!-- user modification -->\n';
      await writeFile(claudeMd, modified, 'utf8');

      await installCommand(makeOptions(), tempDir, fakeGit);

      expect(await readFile(claudeMd, 'utf8')).toBe(modified);
    });

    it('hashes a guidance file independently of its region content', async () => {
      const claudeHome = await setupClaudeHome();
      await installCommand(makeOptions(), tempDir, fakeGit);
      const claudeMd = path.join(claudeHome, 'CLAUDE.md');

      const emptyRegionHash = await computeContentHash(claudeMd);
      await fillAmbientRegion(claudeMd);

      expect(await computeContentHash(claudeMd)).toBe(emptyRegionHash);
    });
  });

  describe('uninstall', () => {
    it('removes harness-specific guidance files', async () => {
      const claudeHome = await setupClaudeHome();

      await installCommand(makeOptions(), tempDir, fakeGit);
      expect(existsSync(path.join(claudeHome, 'CLAUDE.md'))).toBe(true);

      await uninstallCommand({ harness: 'claude', force: false }, tempDir);

      expect(existsSync(path.join(claudeHome, 'CLAUDE.md'))).toBe(false);
    });
  });

  describe('status', () => {
    it('reports harness guidance state', async () => {
      await setupClaudeHome();

      await installCommand(makeOptions(), tempDir, fakeGit);

      using stdio = captureStdio({ includeConsole: true });
      await statusCommand({ harness: 'claude' }, tempDir);

      expect(stdio.stdout).toContain('claude:');
      expect(stdio.stdout).toMatch(/\d+ current/);
    });
  });

  describe('include directive expansion errors', () => {
    /**
     * Builds the minimum content tree that the install pipeline expects to traverse, so that a test can inject a
     * deliberately-broken harness guidance source file without depending on the real package content.
     */
    async function buildFakeContentTree(fakeContentDir: string, options: { brokenClaudeBody: string }): Promise<void> {
      await mkdir(path.join(fakeContentDir, 'guidance', 'shared'), { recursive: true });
      await mkdir(path.join(fakeContentDir, 'guidance', '_harnesses', 'claude'), { recursive: true });
      await mkdir(path.join(fakeContentDir, 'guidance', '_harnesses', 'rovo'), { recursive: true });
      await mkdir(path.join(fakeContentDir, 'skills'), { recursive: true });
      await mkdir(path.join(fakeContentDir, 'subagents'), { recursive: true });
      await mkdir(path.join(fakeContentDir, 'scripts'), { recursive: true });

      await writeFile(path.join(fakeContentDir, 'guidance', 'shared', 'AGENTS.md'), '# Fake shared\n', 'utf8');
      await writeFile(
        path.join(fakeContentDir, 'guidance', '_harnesses', 'claude', 'CLAUDE.md'),
        options.brokenClaudeBody,
        'utf8',
      );
    }

    it('propagates a missing-target error from a harness source even in dry-run mode', async () => {
      const fakeContentDir = path.join(tempDir, 'fake-content');
      await buildFakeContentTree(fakeContentDir, { brokenClaudeBody: '<!-- include: ./does-not-exist.md / -->\n' });
      await declareFixtureSource(tempDir, fakeContentDir);

      const claudeHome = await setupClaudeHome();

      await expect(
        installCommand(makeOptions({ harness: 'claude', dryRun: true }), tempDir, fakeGit),
      ).rejects.toMatchObject({
        name: 'DirectiveExpansionError',
        reason: 'not-found',
      });

      // Dry-run mode shouldn't write any harness guidance file, regardless of the failure.
      expect(existsSync(path.join(claudeHome, 'CLAUDE.md'))).toBe(false);
    });

    it('propagates an out-of-tree error during a real install', async () => {
      const fakeContentDir = path.join(tempDir, 'fake-content');
      await buildFakeContentTree(fakeContentDir, { brokenClaudeBody: '<!-- include: ../../../../escape.md / -->\n' });
      await declareFixtureSource(tempDir, fakeContentDir);

      await setupClaudeHome();

      await expect(installCommand(makeOptions({ harness: 'claude' }), tempDir, fakeGit)).rejects.toMatchObject({
        name: 'DirectiveExpansionError',
        reason: 'out-of-tree',
      });
    });
  });

  describe('unresolvable in-body anchors', () => {
    const DEAD_ANCHOR_BODY = '# Fixture guidance\n\nSee [the events](#lifecycle-events).\n';

    it("fails a dry run on a harness guidance file whose anchor doesn't name any heading, writing nothing", async () => {
      const badContentDir = path.join(tempDir, 'bad-content');
      await buildContentTree(badContentDir, { harnessGuidance: { claude: { 'CLAUDE.md': DEAD_ANCHOR_BODY } } });
      await declareFixtureSource(tempDir, badContentDir);
      const claudeHome = await setupClaudeHome();

      await expect(installCommand(makeOptions({ harness: 'claude', dryRun: true }), tempDir, fakeGit)).rejects.toThrow(
        /guidance\/_harnesses\/claude\/CLAUDE\.md contains 1 unresolvable anchor link target/,
      );
      expect(existsSync(path.join(claudeHome, 'CLAUDE.md'))).toBe(false);
    });

    // Shared guidance is inlined into a harness file by an include directive, so its dead anchor is reported against
    // the file that inlines it: The shared source is no longer checked on a route of its own.
    it('fails a dry run on shared guidance inlined into a harness file, writing nothing', async () => {
      const badContentDir = path.join(tempDir, 'bad-content');
      await buildContentTree(badContentDir, { sharedGuidance: { 'AGENTS.md': DEAD_ANCHOR_BODY } });
      await declareFixtureSource(tempDir, badContentDir);
      const claudeHome = await setupClaudeHome();

      await expect(installCommand(makeOptions({ harness: 'claude', dryRun: true }), tempDir, fakeGit)).rejects.toThrow(
        /guidance\/_harnesses\/claude\/CLAUDE\.md contains 1 unresolvable anchor link target/,
      );
      expect(existsSync(path.join(claudeHome, 'CLAUDE.md'))).toBe(false);
    });
  });
});
