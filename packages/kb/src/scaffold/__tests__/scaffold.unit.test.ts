import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { pathExists } from '../../filesystem/exists.ts';
import {
  ALIASES_FILE,
  CI_WORKFLOW_FILE,
  CLAUDE_MEMORY_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  GITIGNORE_FILE,
  LEFTHOOK_FILE,
  MEMEX_OBSERVATIONS_DIR,
  MEMEX_SOURCES_DIR,
  MEMEX_SOURCES_GITATTRIBUTES_FILE,
  PREFERENCES_FILE,
  PRETTIER_CONFIG_FILE,
  README_FILE,
  RECORDS_DIR,
  resolveKbDir,
  SOURCES_DIR,
  SOURCES_GITATTRIBUTES_FILE,
  STORE_MANIFEST_FILE,
} from '../../layout/index.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import { makeMemexStore } from '../../test-utils/make-store.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { requireHigherWriterLevel } from '../../test-utils/require-higher-writer-level.ts';
import { readShippedSchemaFiles } from '../../test-utils/shipped-schemas.ts';
import { selectCanonicalFiles } from '../canonical-set.ts';
import { renderConfigSeed } from '../render-seeds.ts';
import { scaffold } from '../scaffold.ts';

const STORE_NAME = 'notes';

describe(scaffold, () => {
  it('writes the memex set into a store whose root contains store.yaml, and not content/', async () => {
    const storePath = await makeMemexStore();
    const manifest = await readFile(join(storePath, STORE_MANIFEST_FILE), 'utf8');

    const entries = await scaffold({ storePath, name: STORE_NAME });

    expect(entries.map((entry) => entry.path)).toStrictEqual([
      ...selectCanonicalFiles('memex').map((file) => file.path),
      `${RECORDS_DIR}/`,
      `${MEMEX_OBSERVATIONS_DIR}/`,
      `${MEMEX_SOURCES_DIR}/`,
    ]);
    expect(entries.map((entry) => entry.path)).toContain(MEMEX_SOURCES_GITATTRIBUTES_FILE);
    expect(await pathExists(join(storePath, CONTENT_DIR))).toBe(false);
    expect(await readFile(join(storePath, STORE_MANIFEST_FILE), 'utf8')).toBe(manifest);
    expect(await readFile(join(storePath, PRETTIER_CONFIG_FILE), 'utf8')).toContain(`files: ${MEMEX_SOURCES_DIR}/**`);
    const schemas = Object.entries(await readShippedSchemaFiles());
    for (const [path, content] of schemas) {
      expect(await readFile(join(storePath, path), 'utf8')).toBe(content);
    }
  });

  it('replaces a stale schema copy of a memex store under force', async () => {
    const storePath = await makeMemexStore({ 'schemas/observation.schema.json': '{}\n' });

    const entries = await scaffold({ storePath, name: STORE_NAME, force: true });

    expect(entries).toContainEqual({ path: 'schemas/observation.schema.json', action: 'replaced' });
    const shipped = await readShippedSchemaFiles();
    expect(await readFile(join(storePath, 'schemas/observation.schema.json'), 'utf8')).toBe(
      shipped['schemas/observation.schema.json'],
    );
  });

  it('writes every canonical path into an empty directory', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    const entries = await scaffold({ storePath, name: STORE_NAME });

    expect(entries).toEqual([
      { path: EDITORCONFIG_FILE, action: 'created' },
      { path: GITIGNORE_FILE, action: 'created' },
      { path: CONFIG_FILE, action: 'created' },
      { path: ALIASES_FILE, action: 'created' },
      { path: PRETTIER_CONFIG_FILE, action: 'created' },
      { path: LEFTHOOK_FILE, action: 'created' },
      { path: CI_WORKFLOW_FILE, action: 'created' },
      { path: PREFERENCES_FILE, action: 'created' },
      { path: CLAUDE_MEMORY_FILE, action: 'created' },
      { path: README_FILE, action: 'created' },
      { path: SOURCES_GITATTRIBUTES_FILE, action: 'created' },
      { path: `${CONTENT_DIR}/`, action: 'created' },
      { path: `${EVENTS_DIR}/`, action: 'created' },
      { path: `${SOURCES_DIR}/`, action: 'created' },
    ]);
    for (const path of [
      EDITORCONFIG_FILE,
      GITIGNORE_FILE,
      CONFIG_FILE,
      ALIASES_FILE,
      PRETTIER_CONFIG_FILE,
      LEFTHOOK_FILE,
      CI_WORKFLOW_FILE,
      PREFERENCES_FILE,
      CLAUDE_MEMORY_FILE,
      README_FILE,
      SOURCES_GITATTRIBUTES_FILE,
      CONTENT_DIR,
      EVENTS_DIR,
      SOURCES_DIR,
      SOURCES_GITATTRIBUTES_FILE,
    ]) {
      expect(await pathExists(join(storePath, path))).toBe(true);
    }
  });

  it('creates the .kb/ directory that contains the seed files', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath, name: STORE_NAME });

    expect(await pathExists(resolveKbDir(storePath))).toBe(true);
  });

  it('writes only what a partially-populated store lacks', async () => {
    const storePath = await makeStoreWithConfig('targets: []\n');

    const entries = await scaffold({ storePath, name: STORE_NAME });

    expect(entries).toEqual([
      { path: EDITORCONFIG_FILE, action: 'created' },
      { path: GITIGNORE_FILE, action: 'created' },
      { path: CONFIG_FILE, action: 'present' },
      { path: ALIASES_FILE, action: 'created' },
      { path: PRETTIER_CONFIG_FILE, action: 'created' },
      { path: LEFTHOOK_FILE, action: 'created' },
      { path: CI_WORKFLOW_FILE, action: 'created' },
      { path: PREFERENCES_FILE, action: 'created' },
      { path: CLAUDE_MEMORY_FILE, action: 'created' },
      { path: README_FILE, action: 'created' },
      { path: SOURCES_GITATTRIBUTES_FILE, action: 'created' },
      { path: `${CONTENT_DIR}/`, action: 'created' },
      { path: `${EVENTS_DIR}/`, action: 'created' },
      { path: `${SOURCES_DIR}/`, action: 'created' },
    ]);
  });

  it('leaves the content of an existing file untouched', async () => {
    const storePath = await makeStoreWithConfig('targets: []\n');

    await scaffold({ storePath, name: STORE_NAME });

    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe('targets: []\n');
  });

  it('replaces every present managed file under force', async () => {
    const storePath = await makeTempDir('kb-scaffold-');
    const managed = selectCanonicalFiles('legacy').filter((file) => file.ownership === 'managed');
    for (const file of managed) {
      await mkdir(dirname(join(storePath, file.path)), { recursive: true });
      await writeFile(join(storePath, file.path), 'stale\n', 'utf8');
    }

    const entries = await scaffold({ storePath, name: STORE_NAME, force: true });

    for (const file of managed) {
      expect(entries).toContainEqual({ path: file.path, action: 'replaced' });
      expect(await readFile(join(storePath, file.path), 'utf8')).toBe(file.render({ name: STORE_NAME }));
    }
  });

  it('leaves every present seeded file as found under force', async () => {
    const storePath = await makeStoreWithConfig('scope: Kb notes.\nvisibility: private\n');
    await writeFile(join(storePath, ALIASES_FILE), 'aliases:\n  typescript: [ts]\n', 'utf8');

    const entries = await scaffold({ storePath, name: STORE_NAME, force: true });

    expect(entries).toContainEqual({ path: CONFIG_FILE, action: 'present' });
    expect(entries).toContainEqual({ path: ALIASES_FILE, action: 'present' });
    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe('scope: Kb notes.\nvisibility: private\n');
    expect(await readFile(join(storePath, ALIASES_FILE), 'utf8')).toBe('aliases:\n  typescript: [ts]\n');
  });

  it('keeps the entries of an existing .gitignore under force', async () => {
    const storePath = await makeTempDir('kb-scaffold-');
    await writeFile(join(storePath, GITIGNORE_FILE), '.idea/\n', 'utf8');

    const entries = await scaffold({ storePath, name: STORE_NAME, force: true });

    expect(entries).toContainEqual({ path: GITIGNORE_FILE, action: 'present' });
    expect(await readFile(join(storePath, GITIGNORE_FILE), 'utf8')).toBe('.idea/\n');
  });

  it('reports an existing directory as present, force or not', async () => {
    const storePath = await makeTempDir('kb-scaffold-');
    await mkdir(join(storePath, EVENTS_DIR), { recursive: true });

    const entries = await scaffold({ storePath, name: STORE_NAME, force: true });

    expect(entries.filter((entry) => entry.path.endsWith('/'))).toEqual([
      { path: `${CONTENT_DIR}/`, action: 'present' },
      { path: `${EVENTS_DIR}/`, action: 'present' },
      { path: `${SOURCES_DIR}/`, action: 'created' },
    ]);
  });

  it('writes a declaration into the config seed', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath, name: STORE_NAME, declaration: { scope: 'Cooking.', kind: 'domain' } });

    const config = await readFile(join(storePath, CONFIG_FILE), 'utf8');
    expect(config).toBe(renderConfigSeed({ declaration: { scope: 'Cooking.', kind: 'domain' } }));
  });

  it('reports every path as present on a second run', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath, name: STORE_NAME });
    const entries = await scaffold({ storePath, name: STORE_NAME });

    expect(entries).not.toHaveLength(0);
    expect(entries.filter((entry) => entry.action !== 'present')).toEqual([]);
  });
});

describe('scaffold, on a store that requires a higher writer level', () => {
  it('throws a KbWriteGuardError and writes nothing', async () => {
    const store = await makeMemexStore();
    await requireHigherWriterLevel(store);

    await expect(scaffold({ storePath: store, name: 'store' })).rejects.toSatisfy(isKbWriteGuardError);
    expect(await pathExists(join(store, README_FILE))).toBe(false);
  });
});

// region | Helpers

/** Creates a temp store containing a `.kb/` directory and the given `.kb/config.yaml` content; returns its path. */
async function makeStoreWithConfig(config: string): Promise<string> {
  const storePath = await makeTempDir('kb-scaffold-');
  await mkdir(resolveKbDir(storePath), { recursive: true });
  await writeFile(join(storePath, CONFIG_FILE), config, 'utf8');
  return storePath;
}

// endregion | Helpers
