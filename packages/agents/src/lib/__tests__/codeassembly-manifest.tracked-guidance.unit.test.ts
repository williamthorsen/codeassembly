import { mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { resolveDeclaration } from '../codeassembly-manifest.ts';

describe(resolveDeclaration, () => {
  let cwd: string;

  beforeEach(async () => {
    cwd = path.join(tmpdir(), `agents-test-cam-tracked-${Date.now()}-${Math.random().toString(36).slice(2)}`);
    await mkdir(path.join(cwd, '.agents'), { recursive: true });
  });

  afterEach(async () => {
    await rm(cwd, { recursive: true, force: true });
  });

  it("reads the committed file's targets with normalized paths and the declaring file", async () => {
    await writeAgentsFile(
      'codeassembly.yaml',
      'tracked-guidance:\n  - path: ./docs/AGENTS.md\n    rulebooks: [shell, writing]\n',
    );

    const declaration = await resolveDeclaration({ cwd });

    expect(declaration?.trackedGuidance).toEqual([
      {
        path: 'docs/AGENTS.md',
        rulebooks: ['shell', 'writing'],
        declaredIn: path.join(cwd, '.agents', 'codeassembly.yaml'),
      },
    ]);
  });

  it('rejects tracked-guidance in the local tier, naming the file', async () => {
    await writeAgentsFile('codeassembly.yaml', 'rulebooks:\n  use: [shell]\n');
    await writeAgentsFile(
      'codeassembly.local.yaml',
      'tracked-guidance:\n  - path: AGENTS.md\n    rulebooks: [shell]\n',
    );

    await expect(resolveDeclaration({ cwd })).rejects.toThrow(path.join(cwd, '.agents', 'codeassembly.local.yaml'));
  });

  /** Writes one file of the project's declaration chain. */
  async function writeAgentsFile(name: string, content: string): Promise<void> {
    await writeFile(path.join(cwd, '.agents', name), content, 'utf8');
  }
});
