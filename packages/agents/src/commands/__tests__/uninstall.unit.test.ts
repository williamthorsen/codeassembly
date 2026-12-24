import assert from 'node:assert';
import { existsSync, lstatSync } from 'node:fs';
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { silenceConsole } from '@williamthorsen/toolbelt.vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { getManifestPath, readManifest, writeManifest } from '../../lib/manifest.ts';
import { makeFakeGit } from '../../lib/test-utils/make-fake-git.ts';
import type { AgentsManifest, InstallOptions } from '../../lib/types.ts';
import { installCommand } from '../install.ts';
import { buildContentTree } from '../test-utils/build-content-tree.ts';
import { declareFixtureSource } from '../test-utils/declare-fixture-source.ts';
import { RETIRED_CLAUDE_SETTINGS } from '../test-utils/retired-hook-configs.ts';
import { writeInvalidManifest } from '../test-utils/write-invalid-manifest.ts';
import { uninstallCommand } from '../uninstall.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

describe('uninstallCommand', () => {
  let tempDir: string;
  let contentDir: string;

  beforeEach(async () => {
    tempDir = path.join(tmpdir(), `agents-test-uninstall-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    contentDir = path.join(tempDir, 'content');
    await mkdir(tempDir, { recursive: true });
    await buildContentTree(contentDir);
    await declareFixtureSource(tempDir, contentDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function makeInstallOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return {
      harness: 'claude',
      link: false,
      force: false,
      dryRun: false,
      ...overrides,
    };
  }

  /** Creates an owned symlink under the claude harness home pointing to a fresh source file, recorded in a single-entry manifest. */
  async function writeLinkedEntry(
    relativePath: string,
    sourceContent: string,
  ): Promise<{ linkPath: string; source: string }> {
    const linkPath = path.join(tempDir, '.claude', relativePath);
    await mkdir(path.dirname(linkPath), { recursive: true });
    const source = path.join(tempDir, 'source', path.basename(relativePath));
    await mkdir(path.dirname(source), { recursive: true });
    await writeFile(source, sourceContent, 'utf8');
    await symlink(source, linkPath);

    const manifest: AgentsManifest = {
      schemaVersion: 1,
      harnesses: {
        claude: {
          harness: 'claude',
          version: '0.0.0',
          installedAt: new Date().toISOString(),
          entries: [{ relativePath, contentHash: 'sha256:linked', linked: true }],
        },
      },
    };
    await writeManifest(getManifestPath(tempDir), manifest);
    return { linkPath, source };
  }

  it('warns and still removes tracked items when the harness config cannot be parsed', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);
    const settingsPath = path.join(claudeHome, 'settings.json');
    await writeFile(settingsPath, '{ not json', 'utf8');

    using silent = silenceConsole(['warn']);
    await uninstallCommand({ harness: 'claude', force: false }, tempDir);
    const warnLines = silent.warn.mock.calls.map((call) => String(call[0]));

    expect(warnLines.some((line) => line.includes('Skipping hook-entry removal'))).toBe(true);
    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeUndefined();
  });

  it('removes the retired session-lifecycle hook entries but not foreign settings content', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    await installCommand(makeInstallOptions(), tempDir, fakeGit);
    const settingsPath = path.join(claudeHome, 'settings.json');
    await writeFile(settingsPath, RETIRED_CLAUDE_SETTINGS, 'utf8');

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    const settings = await readFile(settingsPath, 'utf8');
    expect(settings).not.toContain('--sentinel codeassembly-agents');
    expect(settings).toContain('"model": "opus"');
    expect(settings).toContain('echo foreign');
  });

  it('should remove only manifest-tracked files', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    const manualFile = path.join(claudeHome, 'agents', 'manual-agent.md');
    await writeFile(manualFile, 'manual content', 'utf8');

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    expect(existsSync(manualFile)).toBe(true);

    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeUndefined();
  });

  it('should report when a harness does not have any installation', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(claudeHome, { recursive: true });

    await expect(uninstallCommand({ harness: 'claude', force: false }, tempDir)).resolves.not.toThrow();
  });

  it('should skip modified files and preserve harness manifest entry', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    const scriptPath = path.join(claudeHome, 'scripts', 'demo.sh');
    await writeFile(scriptPath, '#!/usr/bin/env bash\necho tampered\n', 'utf8');

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    expect(existsSync(scriptPath)).toBe(true);

    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeDefined();
  });

  it('should retain only skipped entries in harness manifest after partial uninstall', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    const scriptPath = path.join(claudeHome, 'scripts', 'demo.sh');
    await writeFile(scriptPath, '#!/usr/bin/env bash\necho tampered\n', 'utf8');

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    const claudeEntries = manifest.harnesses.claude?.entries;
    assert.ok(claudeEntries, 'Expected claude harness entries to be defined');
    expect(claudeEntries).toHaveLength(1);
    expect(claudeEntries[0]?.relativePath).toBe('scripts/demo.sh');
  });

  it('should remove modified files when force is true', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    const scriptPath = path.join(claudeHome, 'scripts', 'demo.sh');
    await writeFile(scriptPath, '#!/usr/bin/env bash\necho tampered\n', 'utf8');

    await uninstallCommand({ harness: 'claude', force: true }, tempDir);

    expect(existsSync(scriptPath)).toBe(false);

    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeUndefined();
  });

  it('removes a dangling owned symlink whose source was deleted', async () => {
    const { linkPath, source } = await writeLinkedEntry('skills/helper.mjs', 'export const x = 1;');
    await rm(source); // Leave the symlink dangling, as a deleted source would.

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    // existsSync already returns false for a dangling link, so assert the link entry itself is gone.
    expect(() => lstatSync(linkPath)).toThrow();
    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeUndefined();
  });

  it('removes an owned symlink whose target content changed, without force', async () => {
    const { linkPath, source } = await writeLinkedEntry('skills/helper.mjs', 'original');
    await writeFile(source, 'changed', 'utf8'); // A symlink doesn't have any user content to preserve.

    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    expect(existsSync(linkPath)).toBe(false);
    const manifest = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(manifest.harnesses.claude).toBeUndefined();
  });

  it('treats a tracked entry already gone from disk as removed', async () => {
    await mkdir(path.join(tempDir, '.claude', 'skills'), { recursive: true });
    const manifest: AgentsManifest = {
      schemaVersion: 1,
      harnesses: {
        claude: {
          harness: 'claude',
          version: '0.0.0',
          installedAt: new Date().toISOString(),
          entries: [{ relativePath: 'skills/missing.md', contentHash: 'sha256:missing', linked: false }],
        },
      },
    };
    await writeManifest(getManifestPath(tempDir), manifest);

    await expect(uninstallCommand({ harness: 'claude', force: false }, tempDir)).resolves.not.toThrow();

    const updated = (await readManifest(getManifestPath(tempDir))).manifest;
    expect(updated.harnesses.claude).toBeUndefined();
  });

  it('warns that an invalid manifest leaves the installed items in place and is replaced', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    await installCommand(makeInstallOptions(), tempDir, fakeGit);
    const manifestPath = await writeInvalidManifest(tempDir);

    using silent = silenceConsole();
    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    expect(silent.warn.mock.calls.map((call) => String(call[0]))).toContainEqual(
      expect.stringContaining(
        `The manifest at ${manifestPath} is invalid or incompatible, so this uninstall cannot identify the items that install deployed and leaves them in place, and replaces its installation records.`,
      ),
    );
    expect(existsSync(path.join(claudeHome, 'scripts', 'demo.sh'))).toBe(true);
  });

  it('does not claim to replace an invalid manifest when no harness is targeted', async () => {
    const manifestPath = await writeInvalidManifest(tempDir);
    const before = await readFile(manifestPath, 'utf8');

    using silent = silenceConsole();
    await uninstallCommand({ harness: 'all', force: false }, tempDir);

    const warnings = silent.warn.mock.calls.map((call) => String(call[0]));
    expect(warnings).toContainEqual(
      expect.stringContaining('cannot identify the items that install deployed and leaves them in place.'),
    );
    expect(warnings).not.toContainEqual(expect.stringContaining('replaces'));
    expect(await readFile(manifestPath, 'utf8')).toBe(before);
  });

  it('does not warn about a valid manifest', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    using silent = silenceConsole();
    await uninstallCommand({ harness: 'claude', force: false }, tempDir);

    expect(silent.warn.mock.calls.map((call) => String(call[0]))).not.toContainEqual(
      expect.stringContaining('invalid or incompatible'),
    );
  });
});
