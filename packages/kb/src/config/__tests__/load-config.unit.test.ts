import { describe, expect, it } from 'vitest';

import { makeKbRoot } from '../../test-utils/kb-root.ts';
import { defaultKbConfig } from '../default-config.ts';
import { isKbLoaderError, KbLoaderError } from '../kb-loader-error.ts';
import { loadKbConfig } from '../load-config.ts';

describe(loadKbConfig, () => {
  it('returns the default config when config.yaml does not exist', async () => {
    const kbRoot = await makeKbRoot();

    expect(await loadKbConfig({ kbRoot })).toEqual(defaultKbConfig);
  });

  it('loads targets and exclude from a valid config.yaml', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets:\n  - "**/*.md"\nexclude:\n  - "drafts/**"\n' });

    expect(await loadKbConfig({ kbRoot })).toEqual({
      targets: ['**/*.md'],
      exclude: ['drafts/**'],
      visibility: defaultKbConfig.visibility,
    });
  });

  it('inherits the default for an omitted field', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets:\n  - "notes/**/*.md"\n' });

    expect(await loadKbConfig({ kbRoot })).toEqual({
      targets: ['notes/**/*.md'],
      exclude: defaultKbConfig.exclude,
      visibility: defaultKbConfig.visibility,
    });
  });

  it('loads a declared visibility', async () => {
    const kbRoot = await makeKbRoot({ config: 'visibility: shared\n' });

    expect(await loadKbConfig({ kbRoot })).toMatchObject({ visibility: 'shared' });
  });

  it('defaults visibility to private when the field is absent', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets:\n  - "notes/**/*.md"\n' });

    expect(await loadKbConfig({ kbRoot })).toMatchObject({ visibility: 'private' });
  });

  it('throws a KbLoaderError naming the file when visibility is not one of the two values', async () => {
    const kbRoot = await makeKbRoot({ config: 'visibility: public\n' });

    await expect(loadKbConfig({ kbRoot })).rejects.toBeInstanceOf(KbLoaderError);
  });

  it('loads a declared scope, kind, and repo', async () => {
    const kbRoot = await makeKbRoot({
      config: 'scope: Notes about the kb package.\nkind: project\nrepo: williamthorsen/codeassembly\n',
    });

    expect(await loadKbConfig({ kbRoot })).toMatchObject({
      scope: 'Notes about the kb package.',
      kind: 'project',
      repo: 'williamthorsen/codeassembly',
    });
  });

  it('omits scope, kind, and repo when the file does not declare them', async () => {
    const kbRoot = await makeKbRoot({ config: 'visibility: shared\n' });

    const config = await loadKbConfig({ kbRoot });

    expect(config).not.toHaveProperty('scope');
    expect(config).not.toHaveProperty('kind');
    expect(config).not.toHaveProperty('repo');
  });

  it('trims a declared scope', async () => {
    const kbRoot = await makeKbRoot({ config: 'scope: "  Coding notes.  "\n' });

    expect(await loadKbConfig({ kbRoot })).toMatchObject({ scope: 'Coding notes.' });
  });

  it.each([
    ['an unknown kind', 'kind: team\n'],
    ['an empty scope', 'scope: "   "\n'],
    ['a repo without an owner', 'repo: codeassembly\n'],
    ['a repo given as a URL', 'repo: https://github.com/williamthorsen/codeassembly\n'],
    ['a repo with a third segment', 'repo: williamthorsen/codeassembly/extra\n'],
  ])('throws a KbLoaderError naming the file for %s', async (_label, config) => {
    const kbRoot = await makeKbRoot({ config });

    await expect(loadKbConfig({ kbRoot })).rejects.toThrow(/config\.yaml/);
    await expect(loadKbConfig({ kbRoot })).rejects.toBeInstanceOf(KbLoaderError);
  });

  it('throws a KbLoaderError naming the file when the YAML is malformed', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets: [unterminated\n' });

    await expect(loadKbConfig({ kbRoot })).rejects.toBeInstanceOf(KbLoaderError);
    await expect(loadKbConfig({ kbRoot })).rejects.toThrow(/config\.yaml/);
  });

  it('attaches the YAML parse failure as the cause', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets: [unterminated\n' });

    await expect(loadKbConfig({ kbRoot })).rejects.toHaveProperty('cause', expect.any(Error));
  });

  it('throws a KbLoaderError naming the file when targets is the wrong type', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets: not-a-list\n' });

    await expect(loadKbConfig({ kbRoot })).rejects.toBeInstanceOf(KbLoaderError);
  });

  it('thrown KbLoaderError is distinguishable from a plain Error via the kind discriminant', async () => {
    const kbRoot = await makeKbRoot({ config: 'targets: 42\n' });

    let thrown: unknown;
    try {
      await loadKbConfig({ kbRoot });
    } catch (error) {
      thrown = error;
    }

    expect(isKbLoaderError(thrown)).toBe(true);
    expect(isKbLoaderError(new Error('plain'))).toBe(false);
  });
});
