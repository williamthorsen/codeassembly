import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { pathExists } from '../../filesystem/exists.ts';
import {
  ALIASES_FILE,
  CI_WORKFLOW_FILE,
  CONFIG_FILE,
  CONTENT_DIR,
  EDITORCONFIG_FILE,
  EVENTS_DIR,
  GITIGNORE_FILE,
  LEFTHOOK_FILE,
  PRETTIER_CONFIG_FILE,
  resolveKbDir,
} from '../../layout/index.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { renderConfigSeed } from '../render-seeds.ts';
import { scaffold } from '../scaffold.ts';

describe(scaffold, () => {
  it('writes every canonical path into an empty directory', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    const entries = await scaffold({ storePath });

    expect(entries).toEqual([
      { path: EDITORCONFIG_FILE, action: 'created' },
      { path: GITIGNORE_FILE, action: 'created' },
      { path: CONFIG_FILE, action: 'created' },
      { path: ALIASES_FILE, action: 'created' },
      { path: PRETTIER_CONFIG_FILE, action: 'created' },
      { path: LEFTHOOK_FILE, action: 'created' },
      { path: CI_WORKFLOW_FILE, action: 'created' },
      { path: `${CONTENT_DIR}/`, action: 'created' },
      { path: `${EVENTS_DIR}/`, action: 'created' },
    ]);
    for (const path of [
      EDITORCONFIG_FILE,
      GITIGNORE_FILE,
      CONFIG_FILE,
      ALIASES_FILE,
      PRETTIER_CONFIG_FILE,
      LEFTHOOK_FILE,
      CI_WORKFLOW_FILE,
      CONTENT_DIR,
      EVENTS_DIR,
    ]) {
      expect(await pathExists(join(storePath, path))).toBe(true);
    }
  });

  it('creates the .kb/ directory that contains the seed files', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath });

    expect(await pathExists(resolveKbDir(storePath))).toBe(true);
  });

  it('writes only what a partially-populated store lacks', async () => {
    const storePath = await makeStoreWithConfig('targets: []\n');

    const entries = await scaffold({ storePath });

    expect(entries).toEqual([
      { path: EDITORCONFIG_FILE, action: 'created' },
      { path: GITIGNORE_FILE, action: 'created' },
      { path: CONFIG_FILE, action: 'present' },
      { path: ALIASES_FILE, action: 'created' },
      { path: PRETTIER_CONFIG_FILE, action: 'created' },
      { path: LEFTHOOK_FILE, action: 'created' },
      { path: CI_WORKFLOW_FILE, action: 'created' },
      { path: `${CONTENT_DIR}/`, action: 'created' },
      { path: `${EVENTS_DIR}/`, action: 'created' },
    ]);
  });

  it('leaves the content of an existing file untouched', async () => {
    const storePath = await makeStoreWithConfig('targets: []\n');

    await scaffold({ storePath });

    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe('targets: []\n');
  });

  it('replaces an existing file under force', async () => {
    const storePath = await makeStoreWithConfig('targets: []\n');

    const entries = await scaffold({ storePath, force: true });

    expect(entries).toContainEqual({ path: CONFIG_FILE, action: 'replaced' });
    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe(renderConfigSeed());
  });

  it('keeps the declared keys of an existing config under force', async () => {
    const storePath = await makeStoreWithConfig('scope: Kb notes.\nkind: project\nrepo: a/b\ntargets: []\n');

    await scaffold({ storePath, force: true });

    const expected = renderConfigSeed({ declaration: { scope: 'Kb notes.', kind: 'project', repo: 'a/b' } });
    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe(expected);
  });

  it('keeps a partial declaration under force', async () => {
    const storePath = await makeStoreWithConfig('scope: Kb notes.\n');

    await scaffold({ storePath, force: true });

    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe(
      renderConfigSeed({ declaration: { scope: 'Kb notes.' } }),
    );
  });

  it('writes the undeclared seed under force when the existing config does not load', async () => {
    const storePath = await makeStoreWithConfig('scope: Kb notes.\nkind: team\n');

    await scaffold({ storePath, force: true });

    expect(await readFile(join(storePath, CONFIG_FILE), 'utf8')).toBe(renderConfigSeed());
  });

  it('reports an existing directory as present, force or not', async () => {
    const storePath = await makeTempDir('kb-scaffold-');
    await mkdir(join(storePath, EVENTS_DIR), { recursive: true });

    const entries = await scaffold({ storePath, force: true });

    expect(entries.filter((entry) => entry.path.endsWith('/'))).toEqual([
      { path: `${CONTENT_DIR}/`, action: 'present' },
      { path: `${EVENTS_DIR}/`, action: 'present' },
    ]);
  });

  it('writes a declaration into the config seed', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath, declaration: { scope: 'Cooking.', kind: 'domain' } });

    const config = await readFile(join(storePath, CONFIG_FILE), 'utf8');
    expect(config).toBe(renderConfigSeed({ declaration: { scope: 'Cooking.', kind: 'domain' } }));
  });

  it('reports every path as present on a second run', async () => {
    const storePath = await makeTempDir('kb-scaffold-');

    await scaffold({ storePath });
    const entries = await scaffold({ storePath });

    expect(entries).not.toHaveLength(0);
    expect(entries.filter((entry) => entry.action !== 'present')).toEqual([]);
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
