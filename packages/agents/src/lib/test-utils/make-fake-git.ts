import type { AgentsGit } from '../git.ts';

/**
 * The fixed answers of a fake git adapter. An omitted field gives callers the answer that they receive outside any
 * repository; a function field answers per argument.
 */
export interface FakeGitAnswers {
  /** Whether `HEAD` is an ancestor of the default branch, per working directory. */
  ancestor?: boolean | ((cwd: string) => boolean);
  /** The commit that `HEAD` is on. */
  headCommit?: string;
  /** The files, relative to the working directory, that contain a needle; `undefined` outside a repository. */
  filesContaining?: (needle: string) => string[] | undefined;
  /** Whether git ignores a path; `undefined` stands for a check that cannot answer. */
  ignored?: boolean | ((filePath: string) => boolean | undefined);
  /** The ref to which `origin/HEAD` points. */
  originHead?: string;
  /** The remotes and their URLs, in git's order; an `Error` stands for git failing, such as when it is absent. */
  remotes?: Readonly<Record<string, string>> | Error;
  /** The working-tree root. */
  topLevel?: string;
  /** The files that the index tracks, relative to the content root; omitted, git is outside a work tree. */
  trackedFiles?: readonly string[];
  /** The refs that resolve. */
  verifiedRefs?: readonly string[];
}

/** Builds a git adapter that returns fixed values. */
export function makeFakeGit(answers: FakeGitAnswers = {}): AgentsGit {
  const { remotes, trackedFiles } = answers;
  return {
    checkIgnored: (_cwd, filePath) =>
      Promise.resolve(typeof answers.ignored === 'function' ? answers.ignored(filePath) : answers.ignored),
    findTopLevel: () => Promise.resolve(answers.topLevel),
    isAncestor: (cwd) =>
      Promise.resolve(typeof answers.ancestor === 'function' ? answers.ancestor(cwd) : (answers.ancestor ?? false)),
    listFilesContaining: (_cwd, needle) => Promise.resolve(answers.filesContaining?.(needle)),
    listRemotes: () =>
      remotes instanceof Error ? Promise.reject(remotes) : Promise.resolve(Object.keys(remotes ?? {})),
    listTrackedFiles: () => {
      if (trackedFiles === undefined) throw new Error('fake git: not inside a work tree');
      return [...trackedFiles];
    },
    readHeadCommit: () => Promise.resolve(answers.headCommit),
    readRemoteUrl: (_cwd, name) =>
      remotes instanceof Error ? Promise.reject(remotes) : Promise.resolve(remotes?.[name]),
    readSymbolicRef: (_cwd, ref) => Promise.resolve(ref === 'origin/HEAD' ? answers.originHead : undefined),
    verifyRef: (_cwd, ref) => Promise.resolve(answers.verifiedRefs?.includes(ref) ?? false),
  };
}
