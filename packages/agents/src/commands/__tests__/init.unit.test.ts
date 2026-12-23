import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveDeclaration } from '../../lib/codeassembly-manifest.ts';
import { buildDeclarationSchemaUrl } from '../../lib/declaration-json-schema.ts';
import type { InstallOptions } from '../../lib/types.ts';
import { initCommand, initGlobalCommand } from '../init.ts';

describe(initCommand, () => {
  let projectRoot: string;

  beforeEach(async () => {
    projectRoot = path.join(tmpdir(), `agents-test-init-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(projectRoot, { recursive: true });
  });

  afterEach(async () => {
    await rm(projectRoot, { recursive: true, force: true });
  });

  function makeOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
  }

  const declarationPath = (): string => path.join(projectRoot, '.agents', 'codeassembly.yaml');

  it('creates codeassembly.yaml with an empty rulebooks declaration, creating .agents if absent', async () => {
    await initCommand(makeOptions(), projectRoot);

    const content = await readFile(declarationPath(), 'utf8');
    expect(content).toContain('rulebooks:');
    expect(content).toContain('use: []');
  });

  it('leads with a modeline naming the schema of this release', async () => {
    await initCommand(makeOptions(), projectRoot);

    const [firstLine] = (await readFile(declarationPath(), 'utf8')).split('\n', 1);
    expect(firstLine).toBe(`# yaml-language-server: $schema=${buildDeclarationSchemaUrl(MANIFEST_VERSION)}`);
  });

  it('names the machine-local guidance file of each harness as the ambient destination', async () => {
    await initCommand(makeOptions(), projectRoot);

    const content = await readFile(declarationPath(), 'utf8');
    expect(content).toContain('CLAUDE.local.md');
    expect(content).toContain('AGENTS.local.md');
  });

  it('includes the harnesses key so that the targeting fallback can be pinned', async () => {
    await initCommand(makeOptions(), projectRoot);

    expect(await readFile(declarationPath(), 'utf8')).toContain('# harnesses:');
  });

  it('scaffolds a harnesses example that targets a harness rather than none', async () => {
    await initCommand(makeOptions(), projectRoot);

    const content = await readFile(declarationPath(), 'utf8');
    // An empty list is honored as "target nothing", so scaffolding one under a comment promising the fallback
    // would disable every deployment for a reader who uncommented it verbatim.
    expect(content).toContain('#   use: [claude]');
    expect(content).toContain('an empty list targets none');
  });

  it('scaffolds a file that parses to zero declared artifacts', async () => {
    await initCommand(makeOptions(), projectRoot);

    expect(await resolveDeclaration({ cwd: projectRoot })).toEqual({
      rulebooks: [],
      skills: [],
      subagents: [],
      collections: [],
      packages: [],
      declinedPackages: [],
      sourcePackages: [],
      sources: [],
      references: [],
      guidanceHooks: new Map(),
      trackedGuidance: [],
      declaredIn: { rulebook: new Map(), skill: new Map(), subagent: new Map(), collection: new Map() },
    });
  });

  it('refuses to overwrite an existing codeassembly.yaml', async () => {
    await mkdir(path.join(projectRoot, '.agents'), { recursive: true });
    await writeFile(declarationPath(), 'rulebooks:\n  use:\n    - shell-conventions\n', 'utf8');

    await expect(initCommand(makeOptions(), projectRoot)).rejects.toThrow(/overwrite/i);

    const preserved = await readFile(declarationPath(), 'utf8');
    expect(preserved).toContain('shell-conventions');
  });

  it('in dry-run mode, does not create the file', async () => {
    await initCommand(makeOptions({ dryRun: true }), projectRoot);

    expect(existsSync(declarationPath())).toBe(false);
  });
});

describe(initGlobalCommand, () => {
  let homeDir: string;

  beforeEach(async () => {
    homeDir = path.join(tmpdir(), `agents-test-init-global-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(homeDir, { recursive: true });
  });

  afterEach(async () => {
    await rm(homeDir, { recursive: true, force: true });
  });

  function makeOptions(overrides: Partial<InstallOptions> = {}): InstallOptions {
    return { harness: 'claude', link: false, force: false, dryRun: false, ...overrides };
  }

  const declarationPath = (): string => path.join(homeDir, '.agents', 'codeassembly.yaml');

  it('creates the home codeassembly.yaml seeded with the dispositioned collections, creating .agents if absent', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    const content = await readFile(declarationPath(), 'utf8');
    expect(content).toContain('collections:');
    expect(content).toContain('- recommended');
    expect(content).toContain('- triage');
    // A personal collection is fitted to one author by definition, so the scaffold names none.
    expect(content).not.toContain('williamthorsen');
  });

  it('leads with a modeline naming the schema of this release', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    const [firstLine] = (await readFile(declarationPath(), 'utf8')).split('\n', 1);
    expect(firstLine).toBe(`# yaml-language-server: $schema=${buildDeclarationSchemaUrl(MANIFEST_VERSION)}`);
  });

  it('includes the harnesses key, which belongs most naturally in this tier', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    expect(await readFile(declarationPath(), 'utf8')).toContain('# harnesses:');
  });

  it('scaffolds a harnesses example that targets a harness rather than none', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    const content = await readFile(declarationPath(), 'utf8');
    expect(content).toContain('#   use: [claude]');
    expect(content).toContain('an empty list targets none');
  });

  it('states that either project-tier file may withdraw a declared harness', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    // Unwrap so that the assertion reads the claim rather than the column at which the comment happens to wrap.
    const prose = (await readFile(declarationPath(), 'utf8')).replaceAll(/\n#\s*/gu, ' ');
    expect(prose).toContain('either project-tier file may withdraw from it with drop');
  });

  it('scaffolds a file that declares the seeded collections', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    expect(await resolveDeclaration({ cwd: homeDir })).toEqual({
      rulebooks: [],
      skills: [],
      subagents: [],
      collections: ['recommended', 'triage'],
      packages: [],
      declinedPackages: [],
      sourcePackages: [],
      sources: [],
      references: [],
      guidanceHooks: new Map(),
      trackedGuidance: [],
      declaredIn: {
        rulebook: new Map(),
        skill: new Map(),
        subagent: new Map(),
        collection: new Map([
          ['recommended', [declarationPath()]],
          ['triage', [declarationPath()]],
        ]),
      },
    });
  });

  it('scaffolds a commented sources entry that names a clone of the content once uncommented', async () => {
    await initGlobalCommand(makeOptions(), homeDir);

    const content = await readFile(declarationPath(), 'utf8');
    const uncommented = content.replace(
      '# sources:\n#   - name: codeassembly-guidance\n#     path: ',
      'sources:\n  - name: codeassembly-guidance\n    path: ',
    );
    expect(uncommented).not.toBe(content);
    await writeFile(declarationPath(), uncommented, 'utf8');

    expect((await resolveDeclaration({ cwd: homeDir }))?.sources).toEqual([
      {
        name: 'codeassembly-guidance',
        dir: path.join(homedir(), 'repos', 'codeassembly-guidance', 'packages', 'guidance', 'content'),
      },
    ]);
  });

  it('refuses to overwrite an existing codeassembly.yaml', async () => {
    await mkdir(path.join(homeDir, '.agents'), { recursive: true });
    await writeFile(declarationPath(), 'collections:\n  use:\n    - recommended\n', 'utf8');

    await expect(initGlobalCommand(makeOptions(), homeDir)).rejects.toThrow(/overwrite/i);

    const preserved = await readFile(declarationPath(), 'utf8');
    expect(preserved).toContain('recommended');
  });

  it('in dry-run mode, does not create the file', async () => {
    await initGlobalCommand(makeOptions({ dryRun: true }), homeDir);

    expect(existsSync(declarationPath())).toBe(false);
  });
});

const MANIFEST_VERSION = readManifestVersion();

// region | Helpers
/** Reads the version from the package manifest directly, independent of the helper under test. */
function readManifestVersion(): string {
  const manifest: unknown = JSON.parse(
    readFileSync(path.resolve(import.meta.dirname, '../../../package.json'), 'utf8'),
  );
  const version: unknown =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest ? manifest.version : undefined;
  if (typeof version !== 'string') throw new TypeError('package.json does not declare a string version');
  return version;
}
// endregion | Helpers
