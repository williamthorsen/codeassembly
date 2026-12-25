import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { resolveDeclaration } from '../../lib/codeassembly-manifest.ts';
import { type DeclaredSources, resolveDeclaredSources } from '../../lib/declared-sources.ts';
import { makeStubGlobalPackages } from '../../lib/test-utils/make-stub-global-packages.ts';
import { writeArtifact, writeRawArtifact } from '../../lib/test-utils/resolver-fixtures.ts';
import { isUsageError } from '../../lib/usage-error.ts';
import { buildCollectionDetail, libraryShowCollectionCommand } from '../library-show-collection.ts';
import { declareFixtureSource, FIXTURE_SOURCE_NAME } from '../test-utils/declare-fixture-source.ts';

describe('library show-collection', () => {
  let baseDir: string;
  let contentDir: string;
  let homeDir: string;
  let projectDir: string;

  beforeEach(async () => {
    baseDir = path.join(tmpdir(), `agents-test-show-collection-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    contentDir = path.join(baseDir, 'content');
    homeDir = path.join(baseDir, 'home');
    projectDir = path.join(baseDir, 'project');
    await mkdir(contentDir, { recursive: true });
    await mkdir(homeDir, { recursive: true });
    await mkdir(projectDir, { recursive: true });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(baseDir, { recursive: true, force: true });
  });

  describe(buildCollectionDetail, () => {
    it('lists the declared members apart from everything that the collection deploys', async () => {
      await writeArtifact(contentDir, 'rulebook', 'typescript-conventions');
      await writeArtifact(contentDir, 'skill', 'people-report', { rulebook: ['typescript-conventions'] });
      await writeArtifact(contentDir, 'collection', 'recommended', { skill: ['people-report'] });
      await declareFixtureSource(projectDir, contentDir);

      const detail = await buildCollectionDetail('recommended', await resolveProjectSources(projectDir));

      expect(detail).toEqual({
        slug: 'recommended',
        source: FIXTURE_SOURCE_NAME,
        dir: contentDir,
        membership: 'explicit',
        members: { rulebooks: [], skills: ['people-report'], subagents: [], collections: [] },
        deploys: { rulebooks: ['typescript-conventions'], skills: ['people-report'], subagents: [] },
      });
    });

    it('names a nested collection among the members and deploys what it contains', async () => {
      await writeArtifact(contentDir, 'skill', 'people-report');
      await writeArtifact(contentDir, 'collection', 'base', { skill: ['people-report'] });
      await writeArtifact(contentDir, 'collection', 'top', { collection: ['base'] });
      await declareFixtureSource(projectDir, contentDir);

      const detail = await buildCollectionDetail('top', await resolveProjectSources(projectDir));

      expect(detail.members.collections).toEqual(['base']);
      expect(detail.deploys.skills).toEqual(['people-report']);
    });

    it("expands an '@library' membership to its source's catalog and reports the token", async () => {
      await writeArtifact(contentDir, 'rulebook', 'typescript-conventions');
      await writeArtifact(contentDir, 'skill', 'people-report');
      await writeArtifact(contentDir, 'collection', 'all', '@library');
      await declareFixtureSource(projectDir, contentDir);

      const detail = await buildCollectionDetail('all', await resolveProjectSources(projectDir));

      expect(detail.membership).toBe('@library');
      expect(detail.members).toEqual({
        rulebooks: ['typescript-conventions'],
        skills: ['people-report'],
        subagents: [],
        collections: [],
      });
    });

    it('resolves a shadowed slug from the higher-precedence source', async () => {
      const orgDir = path.join(baseDir, 'org');
      await writeArtifact(contentDir, 'skill', 'library-skill');
      await writeArtifact(contentDir, 'collection', 'recommended', { skill: ['library-skill'] });
      await writeArtifact(orgDir, 'skill', 'org-skill');
      await writeArtifact(orgDir, 'collection', 'recommended', { skill: ['org-skill'] });
      await declareFixtureSource(projectDir, contentDir, `sources:\n  - name: org\n    path: ${orgDir}\n`);

      const detail = await buildCollectionDetail('recommended', await resolveProjectSources(projectDir));

      expect(detail).toMatchObject({ source: 'org', members: { skills: ['org-skill'] } });
    });

    it('throws a usage error that suggests the closest collection for an unknown slug', async () => {
      await writeArtifact(contentDir, 'collection', 'recommended');
      await declareFixtureSource(projectDir, contentDir);

      const result = buildCollectionDetail('recomended', await resolveProjectSources(projectDir));

      await expect(result).rejects.toSatisfy(isUsageError);
      await expect(result).rejects.toThrow('Did you mean "recommended"?');
    });

    it('throws an error that is not a usage error, naming the collection, when a member does not resolve', async () => {
      await writeRawArtifact(contentDir, 'collection', 'broken', 'members:\n  skills:\n    - ghost');
      await declareFixtureSource(projectDir, contentDir);

      const result = buildCollectionDetail('broken', await resolveProjectSources(projectDir));

      await expect(result).rejects.not.toSatisfy(isUsageError);
      await expect(result).rejects.toThrow(/Cannot resolve collection "broken": .*ghost/);
    });
  });

  describe(libraryShowCollectionCommand, () => {
    it('reads the home chain when global is set', async () => {
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      await writeArtifact(contentDir, 'collection', 'empty');
      await declareFixtureSource(homeDir, contentDir);

      await libraryShowCollectionCommand('empty', { global: true, json: true }, projectDir, homeDir);

      expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({ slug: 'empty', source: FIXTURE_SOURCE_NAME });
    });

    it('resolves a collection from a declared package that only the global lookup reports', async () => {
      const info = vi.spyOn(console, 'info').mockImplementation(() => {});
      const packageDir = path.join(baseDir, 'global', 'node_modules', '@ca-fixture', 'global-cli');
      await mkdir(packageDir, { recursive: true });
      await writeFile(
        path.join(packageDir, 'package.json'),
        JSON.stringify({ name: '@ca-fixture/global-cli', codeassembly: { content: 'agents' } }),
        'utf8',
      );
      await writeArtifact(path.join(packageDir, 'agents'), 'collection', 'global-bundle');
      await declareFixtureSource(homeDir, contentDir, "packages:\n  use:\n    - '@ca-fixture/global-cli'\n");

      await libraryShowCollectionCommand(
        'global-bundle',
        { global: true, json: true },
        projectDir,
        homeDir,
        makeStubGlobalPackages({ '@ca-fixture/global-cli': packageDir }),
      );

      expect(JSON.parse(String(info.mock.calls[0]?.[0]))).toMatchObject({
        slug: 'global-bundle',
        source: '@ca-fixture/global-cli',
      });
    });

    it('reports a missing declared source before failing on an unknown slug', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const missingDir = path.join(baseDir, 'missing');
      await writeArtifact(contentDir, 'collection', 'recommended');
      await declareFixtureSource(projectDir, contentDir, `sources:\n  - name: org\n    path: ${missingDir}\n`);

      const result = libraryShowCollectionCommand('org-bundle', { global: false }, projectDir, homeDir);

      await expect(result).rejects.toSatisfy(isUsageError);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining(`Declared source "org" (${missingDir}) does not exist.`),
      );
    });
  });
});

// region | Helpers

/** Resolves the sources declared by the project chain at `projectDir`, as the command does without `--global`. */
async function resolveProjectSources(projectDir: string): Promise<DeclaredSources> {
  return resolveDeclaredSources({
    baseDir: projectDir,
    declaration: await resolveDeclaration({ cwd: projectDir, domain: 'project' }),
  });
}

// endregion | Helpers
