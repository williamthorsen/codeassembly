import { execFileSync } from 'node:child_process';

import { makeTempDir } from './make-temp-dir.ts';

/**
 * Creates a bare repository in a new temporary directory, adds it to the repository at `repo` as `origin`, and pushes
 * the current branch to it as that branch's upstream. Returns the bare repository's path.
 */
export async function addBareUpstream(repo: string): Promise<string> {
  const remote = await makeTempDir('kb-remote-');
  execFileSync('git', ['init', '--quiet', '--bare', remote]);
  runGitInFixture(repo, 'remote', 'add', 'origin', remote);
  runGitInFixture(repo, 'push', '--quiet', '--set-upstream', 'origin', 'HEAD');
  return remote;
}

/**
 * Clones `remote` into a new temporary directory with the same deterministic configuration as `initGitRepo`, and
 * returns the clone's path.
 */
export async function cloneFixture(remote: string): Promise<string> {
  const clone = await makeTempDir('kb-clone-');
  execFileSync('git', ['clone', '--quiet', remote, clone]);
  configureFixture(clone);
  return clone;
}

/** Stages everything under `dir` and commits it with `message`, returning the new commit SHA. */
export function commitAll(dir: string, message: string): string {
  runGitInFixture(dir, 'add', '--all');
  runGitInFixture(dir, 'commit', '--quiet', '--message', message);
  return runGitInFixture(dir, 'rev-parse', 'HEAD').trim();
}

/**
 * Initializes a git repository in `dir` with a deterministic identity, signing disabled, and automatic maintenance
 * disabled, whose background run can still be writing into `.git/` when the test removes the directory.
 */
export function initGitRepo(dir: string): void {
  runGitInFixture(dir, 'init', '--quiet');
  configureFixture(dir);
}

/** Runs `git` in `dir` with the given arguments and returns its UTF-8 stdout. For fixture setup only. */
export function runGitInFixture(dir: string, ...args: string[]): string {
  return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
}

// region | Helpers

/** Sets a deterministic identity, disables signing, and disables automatic maintenance in the repository at `dir`. */
function configureFixture(dir: string): void {
  runGitInFixture(dir, 'config', 'user.email', 'test@example.com');
  runGitInFixture(dir, 'config', 'user.name', 'Test');
  runGitInFixture(dir, 'config', 'commit.gpgsign', 'false');
  runGitInFixture(dir, 'config', 'maintenance.auto', 'false');
  runGitInFixture(dir, 'config', 'gc.auto', '0');
}

// endregion | Helpers
