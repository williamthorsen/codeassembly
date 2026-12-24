import { mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { writeArtifact, writeRawArtifact } from '../../lib/test-utils/resolver-fixtures.ts';
import { isUsageError } from '../../lib/usage-error.ts';
import { buildCollectionDetail } from '../library-show-collection.ts';
import { declareFixtureSource, FIXTURE_SOURCE_NAME } from '../test-utils/declare-fixture-source.ts';

describe(buildCollectionDetail, () => {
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
    await rm(baseDir, { recursive: true, force: true });
  });

  it('lists the declared members apart from everything that the collection deploys', async () => {
    await writeArtifact(contentDir, 'rulebook', 'typescript-conventions');
    await writeArtifact(contentDir, 'skill', 'people-report', { rulebook: ['typescript-conventions'] });
    await writeArtifact(contentDir, 'collection', 'recommended', { skill: ['people-report'] });
    await declareFixtureSource(projectDir, contentDir);

    const { detail } = await buildCollectionDetail('recommended', { global: false }, projectDir, homeDir);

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

    const { detail } = await buildCollectionDetail('top', { global: false }, projectDir, homeDir);

    expect(detail.members.collections).toEqual(['base']);
    expect(detail.deploys.skills).toEqual(['people-report']);
  });

  it("expands an '@library' membership to its source's catalog and reports the token", async () => {
    await writeArtifact(contentDir, 'rulebook', 'typescript-conventions');
    await writeArtifact(contentDir, 'skill', 'people-report');
    await writeArtifact(contentDir, 'collection', 'all', '@library');
    await declareFixtureSource(projectDir, contentDir);

    const { detail } = await buildCollectionDetail('all', { global: false }, projectDir, homeDir);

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

    const { detail } = await buildCollectionDetail('recommended', { global: false }, projectDir, homeDir);

    expect(detail).toMatchObject({ source: 'org', members: { skills: ['org-skill'] } });
  });

  it('reads the home chain when global is set', async () => {
    await writeArtifact(contentDir, 'collection', 'empty');
    await declareFixtureSource(homeDir, contentDir);

    const { detail } = await buildCollectionDetail('empty', { global: true }, projectDir, homeDir);

    expect(detail.source).toBe(FIXTURE_SOURCE_NAME);
  });

  it('throws a usage error that suggests the closest collection for an unknown slug', async () => {
    await writeArtifact(contentDir, 'collection', 'recommended');
    await declareFixtureSource(projectDir, contentDir);

    const result = buildCollectionDetail('recomended', { global: false }, projectDir, homeDir);

    await expect(result).rejects.toSatisfy(isUsageError);
    await expect(result).rejects.toThrow('Did you mean "recommended"?');
  });

  it('throws an error that is not a usage error, naming the collection, when a member does not resolve', async () => {
    await writeRawArtifact(contentDir, 'collection', 'broken', 'members:\n  skills:\n    - ghost');
    await declareFixtureSource(projectDir, contentDir);

    const result = buildCollectionDetail('broken', { global: false }, projectDir, homeDir);

    await expect(result).rejects.not.toSatisfy(isUsageError);
    await expect(result).rejects.toThrow(/Cannot resolve collection "broken": .*ghost/);
  });
});
