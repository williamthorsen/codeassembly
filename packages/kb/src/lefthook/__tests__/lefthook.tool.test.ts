import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { realGit } from '../../git/git.ts';
import { refreshSharedHooks } from '../../scaffold/refresh-shared-hooks.ts';
import { commitAll, initGitRepo, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { createLefthook } from '../lefthook.ts';

// The lefthook binary that the repository root's devDependencies install.
const LEFTHOOK_BIN = fileURLToPath(new URL('../../../../../node_modules/.bin/lefthook', import.meta.url));

describe('refreshSharedHooks with lefthook', () => {
  it("refreshes a clone's stale copy of a remote config", async () => {
    const { remote, store } = await makeInstalledStore();
    await writeFile(join(remote, HOOKS_FILE), buildHooksConfig('echo V2'));
    commitAll(remote, 'v2');

    const outcome = refreshSharedHooks({ storePath: store, git: realGit, lefthook: createLefthook(LEFTHOOK_OPTIONS) });

    expect(outcome).toEqual({ status: 'refreshed' });
    expect(await readFile(join(store, CACHED_HOOKS_PATH), 'utf8')).toBe(buildHooksConfig('echo V2'));
  });

  it('reports a failed refresh when the remote cannot be reached', async () => {
    const { remote, store } = await makeInstalledStore();
    await writeFile(join(store, 'lefthook.yml'), buildStubConfig(join(remote, 'absent')));

    const outcome = refreshSharedHooks({ storePath: store, git: realGit, lefthook: createLefthook(LEFTHOOK_OPTIONS) });

    expect(outcome).toMatchObject({ status: 'failed' });
  });
});

describe('createLefthook', () => {
  it('reports a binary that is not on PATH', async () => {
    const cwd = await makeTempDir('kb-lefthook-');

    const answer = createLefthook({ command: 'kb-test-absent-lefthook' }).install({ cwd });

    expect(answer).toEqual({ ok: false, message: 'kb-test-absent-lefthook is not on PATH' });
  });
});

// region | Helpers

const HOOKS_FILE = 'hooks.yml';

// Where lefthook keeps its copy of the `main` ref of a remote whose directory is named `remote`.
const CACHED_HOOKS_PATH = join('.git', 'info', 'lefthook-remotes', 'remote-main', HOOKS_FILE);

const LEFTHOOK_OPTIONS = { command: LEFTHOOK_BIN, timeoutMs: 30_000 };

/** Builds a lefthook config whose one pre-push command runs `command`. */
function buildHooksConfig(command: string): string {
  return `pre-push:\n  commands:\n    probe:\n      run: ${command}\n`;
}

/** Builds a store `lefthook.yml` that loads {@link HOOKS_FILE} from the `main` ref of the repository at `remote`. */
function buildStubConfig(remote: string): string {
  return [
    'remotes:',
    `  - git_url: file://${remote}`,
    '    ref: main',
    '    refetch_frequency: 1h',
    '    configs:',
    `      - ${HOOKS_FILE}`,
    '',
  ].join('\n');
}

/**
 * Creates a remote repository whose `main` contains a hooks config, and a store whose `lefthook.yml` loads it and in
 * which `lefthook install` has run, so that the store holds a cached copy of the remote config.
 */
async function makeInstalledStore(): Promise<{ remote: string; store: string }> {
  const root = await makeTempDir('kb-lefthook-');
  const remote = join(root, 'remote');
  const store = join(root, 'store');
  await mkdir(remote);
  await mkdir(store);

  initGitRepo(remote);
  await writeFile(join(remote, HOOKS_FILE), buildHooksConfig('echo V1'));
  commitAll(remote, 'v1');
  runGitInFixture(remote, 'branch', '--move', '--force', 'main');

  initGitRepo(store);
  await writeFile(join(store, 'lefthook.yml'), buildStubConfig(remote));
  const installed = createLefthook(LEFTHOOK_OPTIONS).install({ cwd: store });
  if (!installed.ok) throw new Error(`fixture lefthook install failed: ${installed.message}`);
  return { remote, store };
}

// endregion | Helpers
