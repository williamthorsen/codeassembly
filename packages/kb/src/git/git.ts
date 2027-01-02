/** The git adapter for kb: every git invocation that the package makes, with its parsing. */
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { isRecord } from '../type-guards.ts';

/** The outcome of one git query: its parsed value, or git's failure message. */
export type GitAnswer<T> = { ok: true; value: T } | { ok: false; message: string };

/** The git queries that kb makes, each returning parsed values. */
export interface KbGit {
  /** Counts the commits that only `HEAD` has (`ahead`) and those that only `ref` has (`behind`). */
  countDivergence(input: { cwd: string; ref: string }): GitAnswer<{ ahead: number; behind: number }>;
  /**
   * Returns the absolute path of the git directory shared by every worktree of the repository containing `cwd`: the
   * main worktree's `.git` for a non-bare repository.
   */
  findCommonDir(input: { cwd: string }): GitAnswer<string>;
  /** Returns the merge base of `ref` and `HEAD` in the repository containing `cwd`. */
  findMergeBase(input: { cwd: string; ref: string }): GitAnswer<string>;
  /** Returns the root of the working tree containing `cwd`, symlinks resolved. */
  findTopLevel(input: { cwd: string }): GitAnswer<string>;
  /**
   * Returns the remote and the remote-tracking ref (such as `origin/main`) of the current branch's upstream. Fails for
   * a detached `HEAD`, a branch without an upstream, and an upstream that is a local branch.
   */
  findUpstream(input: { cwd: string }): GitAnswer<{ remote: string; ref: string }>;
  /** Reports whether `ref` contains `path`, resolved against `cwd`. Fails when `ref` cannot be read. */
  hasPathAtRef(input: { cwd: string; ref: string; path: string }): GitAnswer<boolean>;
  /**
   * Lists the files under `cwd` that the working tree adds, modifies, or renames relative to `base`, as paths relative
   * to the working tree's root. A rename is reported at its destination; a deletion is not reported.
   */
  listChangedFiles(input: { cwd: string; base: string }): GitAnswer<string[]>;
  /**
   * Returns every path that git tracks under `root`, plus every untracked path not covered by any ignore rule, as an
   * NFC-normalized set of root-relative, slash-separated paths. Returns `undefined` when git cannot list the paths,
   * because `root` is outside a working tree or git cannot be run at all, so a caller keeps its own scope instead of
   * reading an empty set as "git ignores everything".
   *
   * A tracked file stays in scope even when an ignore rule matches it, since every clone still contains it. That is why
   * the listing unions the two `ls-files` forms rather than running `git check-ignore`, which would report it ignored.
   *
   * Paths are normalized because git reports NFC but `readdir` reports NFD on macOS, and comparing the two forms
   * unnormalized drops every path whose name contains a combining mark.
   */
  listScope(input: { root: string }): ReadonlySet<string> | undefined;
}

/**
 * The git writes that `kb convert` makes. Each runs in the repository containing `cwd`, takes paths relative to `cwd`,
 * and limits itself to `cwd`, so a store below its repository's root is written alone.
 */
export interface KbGitWriter {
  /**
   * Commits the changes under `cwd` alone, skipping the repository's hooks, and returns the new commit's SHA. A change
   * staged outside `cwd` stays staged and out of the commit.
   */
  commitDirectory(input: { cwd: string; message: string }): GitAnswer<string>;
  /**
   * Fetches `remote` into its remote-tracking refs, failing rather than prompting when an HTTPS remote asks for
   * a credential.
   */
  fetchRemote(input: { cwd: string; remote: string }): GitAnswer<undefined>;
  /**
   * Lists the paths under `cwd` that differ from `HEAD` or that git does not track and no ignore rule covers, relative
   * to the repository's root. A rename is reported at its destination.
   */
  listUncommittedPaths(input: { cwd: string }): GitAnswer<string[]>;
  /** Renames a tracked file with `git mv`, creating the destination's parent folders. */
  movePath(input: { cwd: string; from: string; to: string }): GitAnswer<undefined>;
  /**
   * Stages the addition, change, or deletion of each path, taken literally rather than as a glob. A path that git does
   * not track and that an ignore rule covers is left out, so that it stays ignored.
   */
  stagePaths(input: { cwd: string; paths: readonly string[] }): GitAnswer<undefined>;
}

/** The adapter that runs git. */
export const realGit: KbGit = {
  countDivergence,
  findCommonDir,
  findMergeBase,
  findTopLevel,
  findUpstream,
  hasPathAtRef,
  listChangedFiles,
  listScope,
};

/** The writer that runs git. */
export const realGitWriter: KbGitWriter = {
  commitDirectory,
  fetchRemote,
  listUncommittedPaths,
  movePath,
  stagePaths,
};

// region | Helpers

/** Output cap for one `git ls-files`, sized past the listing produced by a large store. */
const GIT_MAX_BUFFER = 64 * 1024 * 1024;

/** Runs `git commit --no-verify -- .` from `cwd`, then reads the new `HEAD`. */
function commitDirectory(input: { cwd: string; message: string }): GitAnswer<string> {
  const commit = runGit({
    cwd: input.cwd,
    args: ['commit', '--quiet', '--no-verify', '--message', input.message, '--', '.'],
  });
  if (!commit.ok) return commit;
  return mapAnswer(runGit({ cwd: input.cwd, args: ['rev-parse', 'HEAD'] }), (stdout) => stdout.trim());
}

/** Runs `git rev-list --left-right --count HEAD...<ref>`, whose left count is `HEAD`'s own commits. */
function countDivergence(input: { cwd: string; ref: string }): GitAnswer<{ ahead: number; behind: number }> {
  const answer = runGit({ cwd: input.cwd, args: ['rev-list', '--left-right', '--count', `HEAD...${input.ref}`] });
  if (!answer.ok) return answer;
  const [ahead, behind] = answer.value.trim().split(/\s+/).map(Number);
  if (ahead === undefined || behind === undefined || Number.isNaN(ahead) || Number.isNaN(behind)) {
    return { ok: false, message: `git rev-list printed unexpected counts: ${answer.value.trim()}` };
  }
  return { ok: true, value: { ahead, behind } };
}

/** Extracts git's stderr from a thrown `execFileSync` error, falling back to the error's own message. */
function extractGitErrorMessage(error: unknown): string {
  if (isRecord(error) && typeof error['stderr'] === 'string' && error['stderr'].trim() !== '') {
    return error['stderr'].trim();
  }
  return describeError(error);
}

/** Runs `git rev-parse --git-common-dir`, asking for an absolute path. */
function findCommonDir(input: { cwd: string }): GitAnswer<string> {
  const answer = runGit({ cwd: input.cwd, args: ['rev-parse', '--path-format=absolute', '--git-common-dir'] });
  return mapAnswer(answer, (stdout) => stdout.trim());
}

/** Runs `git merge-base <ref> HEAD`. */
function findMergeBase(input: { cwd: string; ref: string }): GitAnswer<string> {
  return mapAnswer(runGit({ cwd: input.cwd, args: ['merge-base', input.ref, 'HEAD'] }), (stdout) => stdout.trim());
}

/** Runs `git rev-parse --show-toplevel`. */
function findTopLevel(input: { cwd: string }): GitAnswer<string> {
  return mapAnswer(runGit({ cwd: input.cwd, args: ['rev-parse', '--show-toplevel'] }), (stdout) => stdout.trim());
}

/** Runs `git fetch --quiet <remote>` with terminal prompts disabled. */
function fetchRemote(input: { cwd: string; remote: string }): GitAnswer<undefined> {
  const fetch = runGit({
    cwd: input.cwd,
    args: ['fetch', '--quiet', input.remote],
    env: { GIT_TERMINAL_PROMPT: '0' },
  });
  return mapAnswer(fetch, () => undefined);
}

/** Reads the current branch with `git symbolic-ref`, then its upstream's short name and remote with `for-each-ref`. */
function findUpstream(input: { cwd: string }): GitAnswer<{ remote: string; ref: string }> {
  const branch = runGit({ cwd: input.cwd, args: ['symbolic-ref', '--quiet', 'HEAD'] });
  if (!branch.ok) return { ok: false, message: 'HEAD is detached, so it has no upstream branch' };
  const branchRef = branch.value.trim();
  const upstream = runGit({
    cwd: input.cwd,
    args: ['for-each-ref', '--format=%(upstream:short)%00%(upstream:remotename)', branchRef],
  });
  if (!upstream.ok) return upstream;
  const [ref = '', remote = ''] = upstream.value.trim().split('\0', 2);
  const branchName = branchRef.replace(/^refs\/heads\//, '');
  if (ref === '') return { ok: false, message: `the branch ${branchName} has no upstream branch` };
  if (remote === '' || remote === '.') {
    return {
      ok: false,
      message: `the upstream of the branch ${branchName} is the local branch ${ref}, not a remote one`,
    };
  }
  return { ok: true, value: { remote, ref } };
}

/** Runs `git ls-tree --name-only <ref> -- <path>`, which prints the path only when `ref` contains it. */
function hasPathAtRef(input: { cwd: string; ref: string; path: string }): GitAnswer<boolean> {
  const listing = runGit({ cwd: input.cwd, args: ['ls-tree', '--name-only', input.ref, '--', input.path] });
  return mapAnswer(listing, (stdout) => stdout.trim() !== '');
}

/** Joins paths into the NUL-terminated list that git reads from stdin under `-z` or `--pathspec-file-nul`. */
function joinNulTerminated(paths: readonly string[]): string {
  return paths.map((path) => `${path}\0`).join('');
}

/** Runs `git diff` of the working tree against `base`, limited to `cwd`. */
function listChangedFiles(input: { cwd: string; base: string }): GitAnswer<string[]> {
  // `-z` emits NUL-delimited, unquoted paths so that names with non-ASCII bytes survive verbatim (git's default
  // octal-quoting would otherwise corrupt them); `-- .` limits the diff to `cwd` when it is below the repository root.
  const diff = runGit({
    cwd: input.cwd,
    args: ['diff', '--name-only', '-z', '--diff-filter=AMR', '--find-renames', input.base, '--', '.'],
  });
  return mapAnswer(diff, splitNulDelimited);
}

/** Runs both `git ls-files` forms, tracked and untracked-but-not-ignored, and merges their paths. */
function listScope(input: { root: string }): ReadonlySet<string> | undefined {
  const tracked = runGit({ cwd: input.root, args: ['ls-files', '-z'], maxBuffer: GIT_MAX_BUFFER });
  if (!tracked.ok) return undefined;

  const unignored = runGit({
    cwd: input.root,
    args: ['ls-files', '-z', '--others', '--exclude-standard'],
    maxBuffer: GIT_MAX_BUFFER,
  });
  if (!unignored.ok) return undefined;

  const scope = new Set<string>();
  for (const stdout of [tracked.value, unignored.value]) {
    for (const path of splitNulDelimited(stdout)) {
      scope.add(path.normalize('NFC'));
    }
  }
  return scope;
}

/** Runs `git status --porcelain -z` limited to `cwd`, listing untracked files one by one. */
function listUncommittedPaths(input: { cwd: string }): GitAnswer<string[]> {
  const status = runGit({
    cwd: input.cwd,
    args: ['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', '.'],
    maxBuffer: GIT_MAX_BUFFER,
  });
  return mapAnswer(status, parseStatusPaths);
}

/** Applies `parse` to a successful answer's value, passing a failure through. */
function mapAnswer<T>(answer: GitAnswer<string>, parse: (stdout: string) => T): GitAnswer<T> {
  return answer.ok ? { ok: true, value: parse(answer.value) } : answer;
}

/** Creates the destination's folder, then runs `git mv`. */
function movePath(input: { cwd: string; from: string; to: string }): GitAnswer<undefined> {
  try {
    mkdirSync(dirname(join(input.cwd, input.to)), { recursive: true });
  } catch (error) {
    return { ok: false, message: describeError(error) };
  }
  return mapAnswer(runGit({ cwd: input.cwd, args: ['mv', '--', input.from, input.to] }), () => undefined);
}

/**
 * Parses `git status --porcelain=v1 -z` into its paths. An entry is `XY <path>`, and a rename or copy is followed by
 * its source path as an entry of its own, which is skipped.
 */
function parseStatusPaths(stdout: string): string[] {
  const entries = splitNulDelimited(stdout);
  const paths: string[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index] ?? '';
    paths.push(entry.slice(3));
    if (entry.startsWith('R') || entry.startsWith('C')) index += 1;
  }
  return paths;
}

/**
 * Runs `git -C cwd <args>` and returns its stdout, or a failure that contains git's own stderr. A git that cannot be
 * spawned fails the same way as one that exits non-zero, so the caller receives both as one kind of failure.
 */
function runGit(input: {
  cwd: string;
  args: readonly string[];
  env?: Readonly<Record<string, string>>;
  input?: string;
  maxBuffer?: number;
  successStatuses?: readonly number[];
}): GitAnswer<string> {
  try {
    const stdout = execFileSync('git', ['-C', input.cwd, ...input.args], {
      encoding: 'utf8',
      stdio: [input.input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
      ...(input.env !== undefined && { env: { ...process.env, ...input.env } }),
      ...(input.input !== undefined && { input: input.input }),
      ...(input.maxBuffer !== undefined && { maxBuffer: input.maxBuffer }),
    });
    return { ok: true, value: stdout };
  } catch (error) {
    if (isRecord(error) && input.successStatuses?.includes(Number(error['status'])) === true) {
      return { ok: true, value: typeof error['stdout'] === 'string' ? error['stdout'] : '' };
    }
    return { ok: false, message: extractGitErrorMessage(error) };
  }
}

/** Splits NUL-delimited git output into its non-empty entries. */
function splitNulDelimited(stdout: string): string[] {
  return stdout.split('\0').filter((entry) => entry !== '');
}

/**
 * Runs `git check-ignore` on the paths, then `git add --all` on the paths that it does not report, passing both lists
 * on stdin so that a large conversion stays within the OS limit on arguments.
 */
function stagePaths(input: { cwd: string; paths: readonly string[] }): GitAnswer<undefined> {
  if (input.paths.length === 0) return { ok: true, value: undefined };
  // Without `--no-index`, `check-ignore` does not report a tracked path, so a tracked file that an ignore rule matches
  // is still staged. It exits 1 when it reports no path.
  const check = runGit({
    cwd: input.cwd,
    args: ['check-ignore', '-z', '--stdin'],
    input: joinNulTerminated(input.paths),
    successStatuses: [1],
  });
  if (!check.ok) return check;
  const ignored = new Set(splitNulDelimited(check.value));
  const paths = input.paths.filter((path) => !ignored.has(path));
  if (paths.length === 0) return { ok: true, value: undefined };
  const add = runGit({
    cwd: input.cwd,
    args: ['--literal-pathspecs', 'add', '--all', '--pathspec-from-file=-', '--pathspec-file-nul'],
    input: joinNulTerminated(paths),
  });
  return mapAnswer(add, () => undefined);
}

// endregion | Helpers
