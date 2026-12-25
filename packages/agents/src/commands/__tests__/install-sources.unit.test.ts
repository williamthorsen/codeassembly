import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { silenceConsole } from '@williamthorsen/toolbelt.vitest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { HARNESSES } from '../../lib/harness.ts';
import { makeFakeGit } from '../../lib/test-utils/make-fake-git.ts';
import { makeStubGlobalPackages } from '../../lib/test-utils/make-stub-global-packages.ts';
import type { InstallOptions } from '../../lib/types.ts';
import { installCommand } from '../install.ts';
import { buildContentTree } from '../test-utils/build-content-tree.ts';
import { declareFixtureSource } from '../test-utils/declare-fixture-source.ts';

/** A git adapter that responds as git does outside any repository. */
const fakeGit = makeFakeGit();

const ROVO_HOME = HARNESSES.rovo.homeDir;

/** A claude template shaped like the library's: a preamble, the shared-guidance include, and the ambient region. */
const SOURCE_CLAUDE_TEMPLATE = [
  'Org claude preamble.',
  '',
  '<!-- include: ../../shared/AGENTS.md / -->',
  '',
  '<!-- codeassembly-ambient:start -->',
  '<!-- codeassembly-ambient:end -->',
  '',
].join('\n');

describe('install with declared sources', () => {
  let tempDir: string;
  let contentDir: string;

  beforeEach(async () => {
    tempDir = path.join(tmpdir(), `agents-test-install-sources-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    contentDir = path.join(tempDir, 'content');
    await mkdir(path.join(tempDir, '.claude', 'skills'), { recursive: true });
    await mkdir(path.join(tempDir, '.claude', 'agents'), { recursive: true });
    await mkdir(path.join(tempDir, ROVO_HOME, 'skills'), { recursive: true });
    await mkdir(path.join(tempDir, ROVO_HOME, 'subagents'), { recursive: true });
    await buildContentTree(contentDir);
    await declareFixtureSource(tempDir, contentDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it('reads a declared package that only the global lookup reports', async () => {
    const packageDir = path.join(tempDir, 'global', 'node_modules', '@ca-fixture', 'global-cli');
    await mkdir(path.join(packageDir, 'agents', 'scripts'), { recursive: true });
    await writeFile(
      path.join(packageDir, 'package.json'),
      JSON.stringify({ name: '@ca-fixture/global-cli', codeassembly: { content: 'agents' } }),
      'utf8',
    );
    await writeFile(path.join(packageDir, 'agents', 'scripts', 'global-cli.sh'), '#!/usr/bin/env bash\necho cli\n');
    await declareFixtureSource(tempDir, contentDir, "packages:\n  use:\n    - '@ca-fixture/global-cli'\n");

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(
      makeOptions(),
      tempDir,
      fakeGit,
      makeStubGlobalPackages({ '@ca-fixture/global-cli': packageDir }),
    );

    expect(await readScript(tempDir, 'global-cli.sh')).toContain('echo cli');
  });

  it('deploys a script provided only by the source', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      scripts: { 'org-only.sh': '#!/usr/bin/env bash\necho org\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readScript(tempDir, 'org-only.sh')).toContain('echo org');
  });

  it('leaves in place the lower-precedence scripts that a source does not claim', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      scripts: { 'org-only.sh': '#!/usr/bin/env bash\necho org\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readScript(tempDir, 'demo.sh')).toContain('echo demo');
  });

  it('installs a contested script from the source and warns', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      scripts: { 'demo.sh': '#!/usr/bin/env bash\necho from-source\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readScript(tempDir, 'demo.sh')).toContain('echo from-source');
    expect(warnedLines(silent.warn.mock.calls)).toMatch(
      /demo\.sh is provided by more than one content root.*source "codeassembly"/s,
    );
  });

  // A later-declared source shadows an earlier one, so `higher` is the one declared last.
  it('installs a contested script from the higher-precedence source and warns', async () => {
    const lower = await makeSource(tempDir, 'lower', {
      scripts: { 'contested.sh': '#!/usr/bin/env bash\necho lower\n' },
    });
    const higher = await makeSource(tempDir, 'higher', {
      scripts: { 'contested.sh': '#!/usr/bin/env bash\necho higher\n' },
    });
    await declareSources(tempDir, [
      { name: 'lower', dir: lower },
      { name: 'higher', dir: higher },
    ]);

    using silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readScript(tempDir, 'contested.sh')).toContain('echo higher');
    expect(warnedLines(silent.warn.mock.calls)).toMatch(
      /contested\.sh is provided by more than one content root.*"lower"/s,
    );
  });

  it('warns about a declared source whose directory does not exist and installs from the remaining source', async () => {
    await declareSources(tempDir, [{ name: 'not-yet', dir: path.join(tempDir, 'not-yet') }]);

    using silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(warnedLines(silent.warn.mock.calls)).toMatch(/Declared source "not-yet".*does not exist/s);
    expect(await readScript(tempDir, 'demo.sh')).toContain('echo demo');
  });

  it('refuses a declared source that is not a directory, writing nothing', async () => {
    const filePath = path.join(tempDir, 'a-file');
    await writeFile(filePath, '', 'utf8');
    await declareSources(tempDir, [{ name: 'a-file', dir: filePath }]);

    await expect(installCommand(makeOptions(), tempDir, fakeGit)).rejects.toThrow(/Invalid declared source/);
    expect(existsSync(path.join(tempDir, '.claude', 'scripts'))).toBe(false);
  });

  it('refuses an unusable declared source on a dry run exactly as it refuses the real run', async () => {
    const filePath = path.join(tempDir, 'a-file');
    await writeFile(filePath, '', 'utf8');
    await declareSources(tempDir, [{ name: 'a-file', dir: filePath }]);

    await expect(installCommand(makeOptions({ dryRun: true }), tempDir, fakeGit)).rejects.toThrow(
      /Invalid declared source/,
    );
  });

  it('refuses a declared source declaring an unsupported content format on a dry run', async () => {
    const sourceDir = await makeSource(tempDir, 'future', {});
    await writeFile(path.join(sourceDir, 'codeassembly-content.yaml'), 'format: 99\n', 'utf8');
    await declareSources(tempDir, [{ name: 'future', dir: sourceDir }]);

    await expect(installCommand(makeOptions({ dryRun: true }), tempDir, fakeGit)).rejects.toThrow(
      /Unsupported content format/,
    );
  });

  it('deploys a source template with its own shared guidance inlined', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': SOURCE_CLAUDE_TEMPLATE },
      sharedGuidance: { 'AGENTS.md': '# Org shared guidance\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    const deployed = await readGuidance(tempDir);
    expect(deployed).toContain('Org claude preamble.');
    expect(deployed).toContain('Org shared guidance');
    expect(deployed).not.toContain('Fixture shared guidance');
  });

  it("names the source in the deployed template's provenance marker", async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': SOURCE_CLAUDE_TEMPLATE },
      sharedGuidance: { 'AGENTS.md': '# Org shared guidance\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readGuidance(tempDir)).toContain(
      `Source: guidance/_harnesses/claude/CLAUDE.md in source "org" (${sourceDir})`,
    );
  });

  it('fails when a source provides a template but not the shared guidance that it includes', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': SOURCE_CLAUDE_TEMPLATE },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await expect(installCommand(makeOptions(), tempDir, fakeGit)).rejects.toThrow(
      /Include directive target not found.*org\/guidance\/shared\/AGENTS\.md/s,
    );
  });

  it('installs the template from the higher-precedence root and warns', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': SOURCE_CLAUDE_TEMPLATE },
      sharedGuidance: { 'AGENTS.md': '# Org shared guidance\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(warnedLines(silent.warn.mock.calls)).toMatch(
      /claude guidance template is provided by more than one content root.*source "codeassembly"/s,
    );
  });

  // A template contains the ambient region into which `sync --global` writes. Install deploys one that omits it,
  // leaving the region's absence for sync to classify and report.
  it('deploys a source template without an ambient region', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': 'Org claude preamble, no ambient region.\n' },
    });
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    const deployed = await readGuidance(tempDir);
    expect(deployed).toContain('Org claude preamble, no ambient region.');
    expect(deployed).not.toContain('codeassembly-ambient:start');
  });

  it('ignores a subdirectory in the owning source template directory', async () => {
    const sourceDir = await makeSource(tempDir, 'org', {
      claudeGuidance: { 'CLAUDE.md': SOURCE_CLAUDE_TEMPLATE },
      sharedGuidance: { 'AGENTS.md': '# Org shared guidance\n' },
    });
    await mkdir(path.join(sourceDir, 'guidance', '_harnesses', 'claude', 'fragments'), { recursive: true });
    await writeFile(
      path.join(sourceDir, 'guidance', '_harnesses', 'claude', 'fragments', 'partial.md'),
      '# Fragment\n',
      'utf8',
    );
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readGuidance(tempDir)).toContain('Org claude preamble.');
    expect(existsSync(path.join(tempDir, '.claude', 'fragments'))).toBe(false);
  });

  it('falls back to the lower-precedence source when a source provides only a subdirectory for the harness', async () => {
    const sourceDir = path.join(tempDir, 'sources', 'org');
    await mkdir(path.join(sourceDir, 'guidance', '_harnesses', 'claude', 'fragments'), { recursive: true });
    await writeFile(
      path.join(sourceDir, 'guidance', '_harnesses', 'claude', 'fragments', 'partial.md'),
      '# Fragment\n',
      'utf8',
    );
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions(), tempDir, fakeGit);

    expect(await readGuidance(tempDir)).toContain('Fixture claude preamble.');
  });

  it('retracts a template file not provided by the owning source', async () => {
    using _silent = silenceConsole(['info', 'warn']);
    await installCommand(makeOptions({ harness: 'rovo' }), tempDir, fakeGit);
    expect(existsSync(path.join(tempDir, ROVO_HOME, 'codeassembly-guidance.md'))).toBe(true);

    const sourceDir = path.join(tempDir, 'sources', 'org');
    await mkdir(path.join(sourceDir, 'guidance', '_harnesses', 'rovo'), { recursive: true });
    await writeFile(
      path.join(sourceDir, 'guidance', '_harnesses', 'rovo', 'AGENTS.md'),
      ['Org rovo preamble.', '', '<!-- codeassembly-ambient:start -->', '<!-- codeassembly-ambient:end -->', ''].join(
        '\n',
      ),
      'utf8',
    );
    await declareSources(tempDir, [{ name: 'org', dir: sourceDir }]);

    await installCommand(makeOptions({ harness: 'rovo' }), tempDir, fakeGit);

    expect(existsSync(path.join(tempDir, ROVO_HOME, 'codeassembly-guidance.md'))).toBe(false);
  });
});

// region | Helpers

/**
 * Writes a home declaration under `homeDir` naming `sources` in precedence order, above the fixture tree at
 * `<homeDir>/content`, which stays the lowest-precedence source.
 */
async function declareSources(homeDir: string, sources: ReadonlyArray<{ name: string; dir: string }>): Promise<void> {
  const body = sources.map((source) => `  - name: '${source.name}'\n    path: ${source.dir}`).join('\n');
  await declareFixtureSource(homeDir, path.join(homeDir, 'content'), `sources:\n${body}\n`);
}

/** The install options with which every case runs, targeting the claude harness on a real (non-dry) run. */
function makeOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
  return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
}

/** Creates a source content root under `homeDir` containing the given scripts, claude template, and shared guidance. */
async function makeSource(
  homeDir: string,
  name: string,
  content: {
    claudeGuidance?: Record<string, string>;
    scripts?: Record<string, string>;
    sharedGuidance?: Record<string, string>;
  },
): Promise<string> {
  const dir = path.join(homeDir, 'sources', name);
  await mkdir(dir, { recursive: true });
  await writeFileMap(path.join(dir, 'scripts'), content.scripts);
  await writeFileMap(path.join(dir, 'guidance', '_harnesses', 'claude'), content.claudeGuidance);
  await writeFileMap(path.join(dir, 'guidance', 'shared'), content.sharedGuidance);
  return dir;
}

/** Reads the claude guidance file that the install deployed into the harness home. */
async function readGuidance(homeDir: string): Promise<string> {
  return readFile(path.join(homeDir, '.claude', 'CLAUDE.md'), 'utf8');
}

/** Reads a script that the install deployed into the claude harness home. */
async function readScript(homeDir: string, name: string): Promise<string> {
  return readFile(path.join(homeDir, '.claude', 'scripts', name), 'utf8');
}

/** Joins every line that a silenced run wrote to `console.warn`, so that one regex can match across them. */
function warnedLines(calls: ReadonlyArray<ReadonlyArray<unknown>>): string {
  return calls.map((call) => String(call[0])).join('\n');
}

/** Writes a flat map of file name to content into `dir`, doing nothing when the map is absent. */
async function writeFileMap(dir: string, files: Record<string, string> | undefined): Promise<void> {
  if (files === undefined) {
    return;
  }
  await mkdir(dir, { recursive: true });
  for (const [fileName, body] of Object.entries(files)) {
    await writeFile(path.join(dir, fileName), body, 'utf8');
  }
}

// endregion | Helpers
