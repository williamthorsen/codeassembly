import assert from 'node:assert/strict';
import { mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { addBareUpstream, cloneFixture, commitAll, initGitRepo, runGitInFixture } from '../../test-utils/git-repo.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { makeTree } from '../../test-utils/make-tree.ts';
import { realGit, realGitWriter } from '../git.ts';

const COMBINING_ACUTE_ACCENT = '\u{301}';

/** `Cafe.md` with a combining acute after the `e`: the decomposed form that macOS returns from `readdir`. */
const DECOMPOSED_NAME = `Cafe${COMBINING_ACUTE_ACCENT}.md`;

describe('realGit', () => {
  describe('countDivergence', () => {
    it('counts the commits on each side of a diverged history', async () => {
      const { repo, remote } = await makeRepoWithUpstream();
      const other = await cloneFixture(remote);
      await writeFile(join(other, 'Remote.md'), 'x\n', 'utf8');
      commitAll(other, 'remote commit');
      runGitInFixture(other, 'push', '--quiet');
      await writeFile(join(repo, 'Local.md'), 'x\n', 'utf8');
      commitAll(repo, 'local commit 1');
      await writeFile(join(repo, 'Local2.md'), 'x\n', 'utf8');
      commitAll(repo, 'local commit 2');
      runGitInFixture(repo, 'fetch', '--quiet');

      const upstream = runGitInFixture(repo, 'rev-parse', '--abbrev-ref', '@{upstream}').trim();
      expect(realGit.countDivergence({ cwd: repo, ref: upstream })).toStrictEqual({
        ok: true,
        value: { ahead: 2, behind: 1 },
      });
    });
  });

  describe('fetchRemote', () => {
    it('updates the remote-tracking ref to the remote commit', async () => {
      const { repo, remote } = await makeRepoWithUpstream();
      const other = await cloneFixture(remote);
      await writeFile(join(other, 'Remote.md'), 'x\n', 'utf8');
      const pushed = commitAll(other, 'remote commit');
      runGitInFixture(other, 'push', '--quiet');

      expect(realGitWriter.fetchRemote({ cwd: repo, remote: 'origin' })).toStrictEqual({ ok: true, value: undefined });
      expect(runGitInFixture(repo, 'rev-parse', '@{upstream}').trim()).toBe(pushed);
    });

    it('fails with git message for a remote whose path does not exist', async () => {
      const { repo } = await makeRepoWithUpstream();
      runGitInFixture(repo, 'remote', 'set-url', 'origin', join(repo, 'missing-remote'));

      expect(realGitWriter.fetchRemote({ cwd: repo, remote: 'origin' }).ok).toBe(false);
    });
  });

  describe('findMergeBase', () => {
    it('returns the commit shared by the ref and HEAD', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n' });
      initGitRepo(root);
      const base = commitAll(root, 'base');
      await writeFile(join(root, 'content', 'Added.md'), 'x\n', 'utf8');
      commitAll(root, 'add a note');

      expect(realGit.findMergeBase({ cwd: root, ref: base })).toStrictEqual({ ok: true, value: base });
    });

    it('fails with git message for an unknown ref', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');

      const answer = realGit.findMergeBase({ cwd: root, ref: 'no-such-ref' });

      assert.ok(!answer.ok);
      expect(answer.message).toContain('no-such-ref');
    });
  });

  describe('findTopLevel', () => {
    it('returns the real path of the working tree root from a nested directory', async () => {
      const repo = await makeTree({ 'store/content/Keep.md': 'x\n' });
      initGitRepo(repo);

      expect(realGit.findTopLevel({ cwd: join(repo, 'store') })).toStrictEqual({
        ok: true,
        value: await realpath(repo),
      });
    });

    it('fails outside a git working tree', async () => {
      const root = await makeTempDir('kb-no-repo-');

      expect(realGit.findTopLevel({ cwd: root }).ok).toBe(false);
    });
  });

  describe('findUpstream', () => {
    it('returns the remote and the remote-tracking ref of the current branch', async () => {
      const { repo } = await makeRepoWithUpstream();
      const branch = runGitInFixture(repo, 'branch', '--show-current').trim();

      expect(realGit.findUpstream({ cwd: repo })).toStrictEqual({
        ok: true,
        value: { remote: 'origin', ref: `origin/${branch}` },
      });
    });

    it('fails for a branch without an upstream', async () => {
      const root = await makeTree({ 'Keep.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');

      const answer = realGit.findUpstream({ cwd: root });

      assert.ok(!answer.ok);
      expect(answer.message).toContain('has no upstream branch');
    });

    it('fails for a detached HEAD', async () => {
      const { repo } = await makeRepoWithUpstream();
      runGitInFixture(repo, 'checkout', '--quiet', '--detach');

      const answer = realGit.findUpstream({ cwd: repo });

      assert.ok(!answer.ok);
      expect(answer.message).toContain('detached');
    });

    it('fails for an upstream that is a local branch', async () => {
      const root = await makeTree({ 'Keep.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      runGitInFixture(root, 'branch', '--quiet', 'base-branch');
      runGitInFixture(root, 'branch', '--quiet', '--set-upstream-to', 'base-branch');

      const answer = realGit.findUpstream({ cwd: root });

      assert.ok(!answer.ok);
      expect(answer.message).toContain('not a remote one');
    });
  });

  describe('hasPathAtRef', () => {
    it('reports a path present and a path absent at a ref, resolved against a nested directory', async () => {
      const repo = await makeTree({ 'store/store.yaml': 'x\n' });
      initGitRepo(repo);
      commitAll(repo, 'base');
      const store = join(repo, 'store');

      expect(realGit.hasPathAtRef({ cwd: store, ref: 'HEAD', path: 'store.yaml' })).toStrictEqual({
        ok: true,
        value: true,
      });
      expect(realGit.hasPathAtRef({ cwd: store, ref: 'HEAD', path: 'missing.yaml' })).toStrictEqual({
        ok: true,
        value: false,
      });
    });

    it('fails for a ref that does not exist', async () => {
      const repo = await makeTree({ 'Keep.md': 'x\n' });
      initGitRepo(repo);
      commitAll(repo, 'base');

      expect(realGit.hasPathAtRef({ cwd: repo, ref: 'no-such-ref', path: 'Keep.md' }).ok).toBe(false);
    });
  });

  describe('listChangedFiles', () => {
    it('lists files added since the base and uncommitted edits to tracked files', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n' });
      initGitRepo(root);
      const base = commitAll(root, 'base');
      await writeFile(join(root, 'content', 'Added.md'), 'x\n', 'utf8');
      commitAll(root, 'add a note');
      await writeFile(join(root, 'content', 'Keep.md'), 'x\nlocal edit\n', 'utf8');

      const answer = realGit.listChangedFiles({ cwd: root, base });

      assert.ok(answer.ok);
      expect(answer.value.toSorted()).toStrictEqual(['content/Added.md', 'content/Keep.md']);
    });

    it('reports a rename at its destination', async () => {
      const root = await makeTree({ 'content/Old.md': 'x\n' });
      initGitRepo(root);
      const base = commitAll(root, 'base');
      runGitInFixture(root, 'mv', 'content/Old.md', 'content/New.md');

      expect(realGit.listChangedFiles({ cwd: root, base })).toStrictEqual({ ok: true, value: ['content/New.md'] });
    });

    it('excludes a deleted file', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n', 'content/Remove.md': 'x\n' });
      initGitRepo(root);
      const base = commitAll(root, 'base');
      runGitInFixture(root, 'rm', '--quiet', 'content/Remove.md');

      expect(realGit.listChangedFiles({ cwd: root, base })).toStrictEqual({ ok: true, value: [] });
    });

    it('keeps a non-ASCII path verbatim', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n' });
      initGitRepo(root);
      const base = commitAll(root, 'base');
      await writeFile(join(root, 'content', 'Café.md'), 'x\n', 'utf8');
      commitAll(root, 'add a non-ascii note');

      const answer = realGit.listChangedFiles({ cwd: root, base });

      assert.ok(answer.ok);
      expect(answer.value.map((path) => path.normalize('NFC'))).toStrictEqual(['content/Café.md'.normalize('NFC')]);
    });

    it('limits the listing to a nested directory, reporting paths relative to the repository root', async () => {
      const repo = await makeTree({ 'store/content/Keep.md': 'x\n', 'outside.md': 'x\n' });
      initGitRepo(repo);
      const base = commitAll(repo, 'base');
      await writeFile(join(repo, 'store', 'content', 'Added.md'), 'x\n', 'utf8');
      await writeFile(join(repo, 'outside.md'), 'changed\n', 'utf8');
      commitAll(repo, 'change inside and outside the store');

      expect(realGit.listChangedFiles({ cwd: join(repo, 'store'), base })).toStrictEqual({
        ok: true,
        value: ['store/content/Added.md'],
      });
    });

    it('fails for an unknown base', async () => {
      const root = await makeTree({ 'content/Keep.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');

      expect(realGit.listChangedFiles({ cwd: root, base: 'no-such-ref' }).ok).toBe(false);
    });
  });

  describe('listScope', () => {
    it('includes tracked files and untracked files not ignored by any rule', async () => {
      const root = await makeTree({ 'content/Tracked.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await writeFile(join(root, 'content', 'Untracked.md'), 'x\n', 'utf8');

      const scope = realGit.listScope({ root });

      expect(scope?.has('content/Tracked.md')).toBe(true);
      expect(scope?.has('content/Untracked.md')).toBe(true);
    });

    it('omits an untracked file that an ignore rule covers', async () => {
      const root = await makeTree({
        '.gitignore': 'local/\n*.local.md\n',
        'content/Kept.md': 'x\n',
        'content/local/Scratch.md': 'x\n',
        'content/Draft.local.md': 'x\n',
      });
      initGitRepo(root);
      commitAll(root, 'base');

      const scope = realGit.listScope({ root });

      expect(scope?.has('content/Kept.md')).toBe(true);
      expect(scope?.has('content/local/Scratch.md')).toBe(false);
      expect(scope?.has('content/Draft.local.md')).toBe(false);
    });

    it('keeps a tracked file that an ignore rule matches, since every clone still contains it', async () => {
      const root = await makeTree({ 'content/Draft.local.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'track the note before it is ignored');
      await writeFile(join(root, '.gitignore'), '*.local.md\n', 'utf8');
      commitAll(root, 'ignore the pattern');

      expect(realGit.listScope({ root })?.has('content/Draft.local.md')).toBe(true);
    });

    it('reports a decomposed name in composed form', async () => {
      const root = await makeTree({ [`content/${DECOMPOSED_NAME}`]: 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');

      expect(realGit.listScope({ root })?.has(`content/${DECOMPOSED_NAME}`.normalize('NFC'))).toBe(true);
    });

    it('returns root-relative paths for a root nested below the repository root', async () => {
      const repo = await makeTree({ 'store/content/Kept.md': 'x\n', 'outside.md': 'x\n' });
      initGitRepo(repo);
      commitAll(repo, 'base');

      const scope = realGit.listScope({ root: join(repo, 'store') });

      expect(scope?.has('content/Kept.md')).toBe(true);
      expect(scope?.has('store/content/Kept.md')).toBe(false);
      expect(scope?.has('outside.md')).toBe(false);
    });

    it('returns undefined outside a git working tree', async () => {
      const root = await makeTempDir('kb-no-repo-');

      expect(realGit.listScope({ root })).toBeUndefined();
    });
  });
});

describe('realGitWriter', () => {
  describe('listUncommittedPaths', () => {
    it('lists changed, staged, and untracked paths under cwd alone, relative to the repository root', async () => {
      const repo = await makeTree({ 'store/Kept.md': 'x\n', 'store/Changed.md': 'x\n', 'Outside.md': 'x\n' });
      initGitRepo(repo);
      commitAll(repo, 'base');
      await writeFile(join(repo, 'store', 'Changed.md'), 'y\n', 'utf8');
      await writeFile(join(repo, 'store', 'New.md'), 'x\n', 'utf8');
      await writeFile(join(repo, 'Outside.md'), 'y\n', 'utf8');
      runGitInFixture(repo, 'mv', 'store/Kept.md', 'store/Moved.md');

      const answer = realGitWriter.listUncommittedPaths({ cwd: join(repo, 'store') });

      assert.ok(answer.ok);
      expect(answer.value.toSorted()).toEqual(['store/Changed.md', 'store/Moved.md', 'store/New.md']);
    });

    it('lists nothing for a clean tree, and leaves out an ignored file', async () => {
      const root = await makeTree({ 'Keep.md': 'x\n', '.gitignore': '.DS_Store\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await writeFile(join(root, '.DS_Store'), 'x', 'utf8');

      expect(realGitWriter.listUncommittedPaths({ cwd: root })).toStrictEqual({ ok: true, value: [] });
    });
  });

  describe('movePath and commitDirectory', () => {
    it('commits a rename into a new folder under cwd, leaving a change staged outside it uncommitted', async () => {
      const repo = await makeTree({ 'store/content/Note.md': 'x\n', 'Outside.md': 'x\n' });
      initGitRepo(repo);
      commitAll(repo, 'base');
      await writeFile(join(repo, 'Outside.md'), 'y\n', 'utf8');
      runGitInFixture(repo, 'add', 'Outside.md');
      const store = join(repo, 'store');

      expect(realGitWriter.movePath({ cwd: store, from: 'content/Note.md', to: 'records/deep/Note.md' }).ok).toBe(true);
      const commit = realGitWriter.commitDirectory({ cwd: store, message: 'move' });

      assert.ok(commit.ok);
      expect(commit.value).toBe(runGitInFixture(repo, 'rev-parse', 'HEAD').trim());
      expect(runGitInFixture(repo, 'show', '--name-status', '--format=', 'HEAD').trim()).toMatch(
        /^R\d+\tstore\/content\/Note\.md\tstore\/records\/deep\/Note\.md$/,
      );
      expect(runGitInFixture(repo, 'diff', '--cached', '--name-only').trim()).toBe('Outside.md');
    });

    it('fails with git message when a move names an untracked file', async () => {
      const root = await makeTree({ 'Keep.md': 'x\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await writeFile(join(root, 'Loose.md'), 'x\n', 'utf8');

      const answer = realGitWriter.movePath({ cwd: root, from: 'Loose.md', to: 'records/Loose.md' });

      assert.ok(!answer.ok);
      expect(answer.message).toContain('Loose.md');
    });
  });

  describe('stagePaths', () => {
    it('stages the addition, change, and deletion of each named path and nothing else', async () => {
      const root = await makeTree({ 'Gone.md': 'x\n', 'Changed.md': 'z\n', 'Untouched.md': 'u\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await rm(join(root, 'Gone.md'));
      await writeFile(join(root, 'Changed.md'), 'y\n', 'utf8');
      await writeFile(join(root, 'Untouched.md'), 'edited\n', 'utf8');
      await writeFile(join(root, 'Added.md'), 'a different note\n', 'utf8');
      await writeFile(join(root, 'Stray.md'), 'not named\n', 'utf8');

      const answer = realGitWriter.stagePaths({ cwd: root, paths: ['Added.md', 'Changed.md', 'Gone.md'] });

      expect(answer.ok).toBe(true);
      expect(listStaged(root)).toEqual(['A\tAdded.md', 'D\tGone.md', 'M\tChanged.md']);
    });

    it('leaves out an untracked path that an ignore rule covers', async () => {
      const root = await makeTree({ '.gitignore': '.claude/\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await mkdir(join(root, '.claude'));
      await writeFile(join(root, '.claude', 'CLAUDE.md'), 'x\n', 'utf8');
      await writeFile(join(root, 'store.yaml'), 'y\n', 'utf8');

      const answer = realGitWriter.stagePaths({ cwd: root, paths: ['.claude/CLAUDE.md', 'store.yaml'] });

      expect(answer.ok).toBe(true);
      expect(listStaged(root)).toEqual(['A\tstore.yaml']);
    });

    it('stages the change and the deletion of tracked paths that an ignore rule matches', async () => {
      const root = await makeTree({ 'Kept.log': 'x\n', 'Gone.log': 'y\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await writeFile(join(root, '.gitignore'), '*.log\n', 'utf8');
      await writeFile(join(root, 'Kept.log'), 'changed\n', 'utf8');
      await rm(join(root, 'Gone.log'));

      const answer = realGitWriter.stagePaths({ cwd: root, paths: ['Kept.log', 'Gone.log'] });

      expect(answer.ok).toBe(true);
      expect(listStaged(root)).toEqual(['D\tGone.log', 'M\tKept.log']);
    });

    it('takes a path that contains a glob character literally', async () => {
      const root = await makeTree({ 'a*.md': 'x\n', 'ab.md': 'y\n' });
      initGitRepo(root);
      commitAll(root, 'base');
      await writeFile(join(root, 'a*.md'), 'changed\n', 'utf8');
      await writeFile(join(root, 'ab.md'), 'changed\n', 'utf8');

      const answer = realGitWriter.stagePaths({ cwd: root, paths: ['a*.md'] });

      expect(answer.ok).toBe(true);
      expect(listStaged(root)).toEqual(['M\ta*.md']);
    });

    it('fails with the message of git when it cannot read the paths', async () => {
      const root = await makeTempDir('kb-git-');

      const answer = realGitWriter.stagePaths({ cwd: root, paths: ['store.yaml'] });

      assert.ok(!answer.ok);
      expect(answer.message).toMatch(/not a git repository/i);
    });
  });
});

// region | Helpers

/** Returns the index's changes against `HEAD`, one `<status>\t<path>` line each, sorted. */
function listStaged(root: string): string[] {
  return runGitInFixture(root, 'diff', '--cached', '--name-status', '--no-renames')
    .trim()
    .split('\n')
    .filter((line) => line !== '')
    .toSorted();
}

/** Builds a committed repository whose current branch tracks a new bare remote. */
async function makeRepoWithUpstream(): Promise<{ repo: string; remote: string }> {
  const repo = await makeTree({ 'Keep.md': 'x\n' });
  initGitRepo(repo);
  commitAll(repo, 'base');
  return { repo, remote: await addBareUpstream(repo) };
}

// endregion | Helpers
