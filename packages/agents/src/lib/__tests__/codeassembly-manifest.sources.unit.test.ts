import { mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveDeclaration } from '../codeassembly-manifest.ts';

describe(resolveDeclaration, () => {
  let cwd: string;

  beforeEach(async () => {
    cwd = path.join(tmpdir(), `agents-test-cam-sources-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(path.join(cwd, '.agents'), { recursive: true });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  /** The absolute `.agents/` directory against which a relative source path resolves. */
  const agentsDir = (): string => path.join(cwd, '.agents');

  /** Writes the project-scope `codeassembly.yaml`. */
  async function writeProject(content: string): Promise<void> {
    await writeFile(path.join(cwd, '.agents', 'codeassembly.yaml'), content, 'utf8');
  }

  /** Writes the project-local `codeassembly.local.yaml`. */
  async function writeLocal(content: string): Promise<void> {
    await writeFile(path.join(cwd, '.agents', 'codeassembly.local.yaml'), content, 'utf8');
  }

  describe('sources', () => {
    it('resolves a relative source path against the declaring file’s .agents/ directory', async () => {
      await writeProject('sources:\n  - name: org\n    path: ../shared-guidance\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([{ name: 'org', dir: path.resolve(agentsDir(), '../shared-guidance') }]);
    });

    it('keeps an absolute source path unchanged', async () => {
      await writeProject('sources:\n  - name: org\n    path: /opt/guidance\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([{ name: 'org', dir: '/opt/guidance' }]);
    });

    it('expands a ~-prefixed source path against the home directory', async () => {
      await writeProject('sources:\n  - name: home\n    path: ~/guidance\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([{ name: 'home', dir: path.join(homedir(), 'guidance') }]);
    });

    it('orders sources highest-precedence-first: Later-declared shadows earlier within one file', async () => {
      await writeProject('sources:\n  - name: a\n    path: /a\n  - name: b\n    path: /b\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([
        { name: 'b', dir: '/b' },
        { name: 'a', dir: '/a' },
      ]);
    });

    it('ranks a higher-tier source above a lower-tier one', async () => {
      await writeProject('sources:\n  - name: org\n    path: /org\n');
      await writeLocal('sources:\n  - name: local\n    path: /local\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([
        { name: 'local', dir: '/local' },
        { name: 'org', dir: '/org' },
      ]);
    });

    it('remaps a repeated source name to the later path and moves it ahead of an unremapped source', async () => {
      await writeProject('sources:\n  - name: org\n    path: /org-old\n  - name: other\n    path: /other\n');
      await writeLocal('sources:\n  - name: org\n    path: /org-new\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([
        { name: 'org', dir: '/org-new' },
        { name: 'other', dir: '/other' },
      ]);
    });

    it('names a package source after its package unless it declares a name, leaving the package unresolved', async () => {
      await writeProject('sources:\n  - package: "@scope/lib"\n  - name: other\n    package: lib\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([
        { name: 'other', package: 'lib' },
        { name: '@scope/lib', package: '@scope/lib' },
      ]);
    });

    it('lets a higher tier remap a package source to a path by repeating its name', async () => {
      await writeProject('sources:\n  - package: lib\n  - name: other\n    path: /other\n');
      await writeLocal('sources:\n  - name: lib\n    path: /clone\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([
        { name: 'lib', dir: '/clone' },
        { name: 'other', dir: '/other' },
      ]);
    });

    it('lets a higher tier remap a path source to a package by repeating its name', async () => {
      await writeProject('sources:\n  - name: lib\n    path: /clone\n');
      await writeLocal('sources:\n  - name: lib\n    package: "@scope/lib"\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([{ name: 'lib', package: '@scope/lib' }]);
    });

    it('discards a lower-tier source declaration when a higher tier declares root: true', async () => {
      await writeProject('sources:\n  - name: org\n    path: /org\n');
      await writeLocal('root: true\nsources:\n  - name: local\n    path: /local\n');
      const declaration = await resolveDeclaration({ cwd });
      expect(declaration?.sources).toEqual([{ name: 'local', dir: '/local' }]);
    });
  });
});
