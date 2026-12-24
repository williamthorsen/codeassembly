import { mkdir, rm, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { captureStdio } from '@williamthorsen/toolbelt.testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { recordFailedHomeAttempt } from '../../lib/home-provenance.ts';
import { makeFakeGit } from '../../lib/test-utils/make-fake-git.ts';
import type { InstallOptions } from '../../lib/types.ts';
import { readManifestVersion } from '../../test-utils/read-manifest-version.ts';
import { installCommand } from '../install.ts';
import { statusCommand } from '../status.ts';
import { buildContentTree } from '../test-utils/build-content-tree.ts';
import { declareFixtureSource } from '../test-utils/declare-fixture-source.ts';
import { writeInvalidManifest } from '../test-utils/write-invalid-manifest.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

describe('statusCommand', () => {
  let tempDir: string;
  let contentDir: string;

  beforeEach(async () => {
    tempDir = path.join(tmpdir(), `agents-test-status-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    contentDir = path.join(tempDir, 'content');
    await mkdir(tempDir, { recursive: true });
    await buildContentTree(contentDir);
    await declareFixtureSource(tempDir, contentDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function makeInstallOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
  }

  it('reports which installation last wrote the home domain', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).toContain(`Home domain last written by ${readManifestVersion()}`);
    expect(stdio.stdout).toContain('via `install`');
  });

  it('leads with a failed last attempt and dates the guidance still in effect', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    await installCommand(makeInstallOptions(), tempDir, fakeGit);
    await recordFailedHomeAttempt('sync --global', { summary: 'two rulebooks rejected', defectCount: 2 }, tempDir);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stderr).toContain('The last home-domain write attempt failed');
    expect(stdio.stderr).toContain('`sync --global`');
    expect(stdio.stderr).toContain('2 defect(s)');
    expect(stdio.stdout).toContain('Home domain last written by');
    expect(stdio.stdout).toContain('day(s) old');
  });

  it('reports a machine with a failed attempt and without a recorded write', async () => {
    await recordFailedHomeAttempt('install', { summary: 'rejected' }, tempDir);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stderr).toContain('The last home-domain write attempt failed');
    expect(stdio.stdout).toContain("The home domain doesn't have a recorded write.");
  });

  it('stays silent about provenance when nothing has written the home domain', async () => {
    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).not.toContain('Home domain last written');
  });

  it('should report all entries as current after install', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).toContain('current');
    expect(stdio.stdout).not.toContain('modified:');
    expect(stdio.stdout).not.toContain('missing:');
  });

  it('should report not installed for a harness without a manifest', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(claudeHome, { recursive: true });

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).toContain('Not installed');
  });

  it('reports missing when an installed file is deleted', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    await unlink(path.join(claudeHome, 'CLAUDE.md'));

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).toContain('missing:');
  });

  it('reports modified when an installed file is overwritten', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });

    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    await writeFile(path.join(claudeHome, 'CLAUDE.md'), 'tampered content', 'utf8');

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stdout).toContain('modified:');
  });

  it('warns that an invalid manifest leaves every harness reported as not installed', async () => {
    const manifestPath = await writeInvalidManifest(tempDir);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stderr).toContain(
      `The manifest at ${manifestPath} is invalid or incompatible, so every harness reports as not installed.`,
    );
    expect(stdio.stdout).toContain('claude: Not installed');
  });

  it('does not warn about a valid manifest', async () => {
    const claudeHome = path.join(tempDir, '.claude');
    await mkdir(path.join(claudeHome, 'skills'), { recursive: true });
    await mkdir(path.join(claudeHome, 'agents'), { recursive: true });
    await installCommand(makeInstallOptions(), tempDir, fakeGit);

    using stdio = captureStdio({ includeConsole: true });
    await statusCommand({ harness: 'claude' }, tempDir);

    expect(stdio.stderr).not.toContain('invalid or incompatible');
  });
});
