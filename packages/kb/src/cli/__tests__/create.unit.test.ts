import { mkdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadKbConfig } from '../../config/load-config.ts';
import { loadKbRegistry } from '../../discovery/load-registry.ts';
import { pathExists } from '../../filesystem/exists.ts';
import { resolveKbDir } from '../../layout/index.ts';
import { TEST_DECLARATION_ARGS } from '../../test-utils/declaration.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { run } from '../run.ts';
import type { SelectKbChoice, SelectKbPrompt } from '../select-kb-prompt.ts';

describe('kb create', () => {
  it('scaffolds a store in cwd and registers it under the directory name', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain(basename(cwd));
    expect(result.stdout).toContain('Registered in');
    expect(await pathExists(join(cwd, '.kb', 'config.yaml'))).toBe(true);
    expect(await pathExists(join(cwd, 'content', 'events'))).toBe(true);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries[0]?.name).toBe(basename(cwd));
  });

  it('registers under the provided --name', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--name', 'custom'], cwd, home });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries[0]?.name).toBe('custom');
  });

  it('scaffolds without writing the registry when --no-register is given', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--no-register'], cwd, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Not registered');
    expect(await pathExists(join(cwd, '.kb', 'config.yaml'))).toBe(true);
    expect(await pathExists(getRegistryPathFor(home))).toBe(false);
  });

  it('exits 2 when a store already exists in cwd', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await mkdir(join(cwd, '.kb'), { recursive: true });

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('already exists');
  });

  it('exits 2 when the store name is already registered', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    const registryPath = getRegistryPathFor(home);
    await seedRegistry(registryPath, `kbs:\n  ${basename(cwd)}:\n    path: /elsewhere\n`);

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('already registered');
  });

  it('exits 2 on an unknown flag', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--bogus'], cwd, home });

    expect(result.exitCode).toBe(2);
  });

  it('writes the description from --description into the registry entry', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS, '--description', 'My personal vault'],
      cwd,
      home,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('My personal vault');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries[0]?.description).toBe('My personal vault');
  });

  it('accepts the equals form of --description', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--description=Inline form'], cwd, home });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries[0]?.description).toBe('Inline form');
  });

  it('registers without a description when --description is omitted', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries[0]?.description).toBeUndefined();
  });

  it('exits 2 when --description is combined with --no-register', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS, '--no-register', '--description', 'Nowhere to go'],
      cwd,
      home,
    });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--description cannot be combined with --no-register');
    expect(await pathExists(join(cwd, '.kb', 'config.yaml'))).toBe(false);
  });

  it('exits 2 when --description is given without a value', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--description'], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--description requires a value');
  });

  it('exits 2 when --description is given an empty value', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--description', ''], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--description requires a value');
    expect(await pathExists(join(cwd, '.kb', 'config.yaml'))).toBe(false);
  });

  it('lists --description in the command help', async () => {
    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--help'], cwd: '/tmp', home: '/tmp' });

    expect(result.stdout).toContain('--description');
  });

  it('describes the sorted registry in the command help', async () => {
    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--help'], cwd: '/tmp', home: '/tmp' });

    expect(result.stdout).toContain('alphabetical order');
  });

  it('exits 2 when --name is given without a value', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--name'], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--name requires a value');
  });

  it('exits 2 when --name is given an empty value, leaving nothing scaffolded', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--name', ''], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--name requires a value');
    expect(await pathExists(join(cwd, '.kb', 'config.yaml'))).toBe(false);
    expect(await pathExists(getRegistryPathFor(home))).toBe(false);
  });

  it('exits 2 when --name= is given with an empty value', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--name='], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('--name requires a value');
  });

  it('prints command help with --help', async () => {
    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS, '--help'], cwd: '/tmp', home: '/tmp' });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('kb create');
  });

  it('lists create in the top-level help', async () => {
    const result = await run({ argv: [], cwd: '/tmp', home: '/tmp' });

    expect(result.stdout).toContain('create');
  });

  it('sets the new store as the default when the registry is empty', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Set as the default knowledge base.');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe(basename(cwd));
  });

  it('prompts to choose the default when other KBs exist and none is set', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs:\n  existing:\n    path: /abs/existing\n');

    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS],
      cwd,
      home,
      selectKb: stubPrompt({ kind: 'kb', index: 0 }),
    });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('existing');
  });

  it('offers the newly-created store among the picker choices', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs:\n  existing:\n    path: /abs/existing\n');

    // The entries sort as "existing" then the temp directory's name, so index 1 selects the new store.
    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS],
      cwd,
      home,
      selectKb: stubPrompt({ kind: 'kb', index: 1 }),
    });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe(basename(cwd));
  });

  it('exits 0 once the store is created even when the delegated selection fails', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs:\n  existing:\n    path: /abs/existing\n');

    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS],
      cwd,
      home,
      selectKb: stubPrompt({ kind: 'kb', index: 99 }),
    });

    expect(result.exitCode).toBe(0);
    expect(result.stderr).toContain('invalid selection');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.entries.some((entry) => entry.name === basename(cwd))).toBe(true);
    expect(config.defaultKb).toBeUndefined();
  });

  it('leaves the default unset and points to set-default when other KBs exist and stdin is non-interactive', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs:\n  existing:\n    path: /abs/existing\n');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('kb set-default');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb).toBeUndefined();
  });

  it('still succeeds without setting a default when the picker is cancelled', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'kbs:\n  existing:\n    path: /abs/existing\n');

    const result = await run({
      argv: ['create', ...TEST_DECLARATION_ARGS],
      cwd,
      home,
      selectKb: stubPrompt({ kind: 'cancel' }),
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('No changes made.');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb).toBeUndefined();
  });

  it("leaves an existing default unchanged and doesn't announce a default", async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');
    await seedRegistry(getRegistryPathFor(home), 'default_kb: existing\nkbs:\n  existing:\n    path: /abs/existing\n');

    const result = await run({ argv: ['create', ...TEST_DECLARATION_ARGS], cwd, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain('Set as the default knowledge base.');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('existing');
  });
});

describe('kb create declaration', () => {
  it('writes a project declaration into .kb/config.yaml and reports it', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({
      argv: [
        'create',
        '--scope',
        '  Notes about the kb package.  ',
        '--kind=project',
        '--repo=williamthorsen/codeassembly',
      ],
      cwd,
      home,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Kind: project (williamthorsen/codeassembly)');
    expect(result.stdout).toContain('Scope: Notes about the kb package.');
    expect(await loadKbConfig({ kbRoot: { path: cwd, kbDir: resolveKbDir(cwd) } })).toMatchObject({
      scope: 'Notes about the kb package.',
      kind: 'project',
      repo: 'williamthorsen/codeassembly',
    });
  });

  it('writes a domain declaration with the equals form of --scope', async () => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({
      argv: ['create', '--scope=Cooking notes.', '--kind', 'domain', '--no-register'],
      cwd,
      home,
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Kind: domain');
    expect(await loadKbConfig({ kbRoot: { path: cwd, kbDir: resolveKbDir(cwd) } })).toMatchObject({
      scope: 'Cooking notes.',
      kind: 'domain',
    });
  });

  it.each([
    ['--scope is missing', ['--kind', 'domain'], '--scope is required'],
    ['--scope is blank', ['--scope', ' '.repeat(3), '--kind', 'domain'], '--scope is required'],
    ['--kind is missing', ['--scope', 'Cooking.'], '--kind is required'],
    ['--kind is unknown', ['--scope', 'Cooking.', '--kind', 'team'], '--kind must be project or domain'],
    ['--kind project lacks --repo', ['--scope', 'Kb.', '--kind', 'project'], '--kind project requires --repo'],
    [
      '--repo comes with --kind domain',
      ['--scope', 'Cooking.', '--kind', 'domain', '--repo', 'a/b'],
      'cannot be combined',
    ],
    ['--repo is a URL', ['--scope', 'Kb.', '--kind', 'project', '--repo', 'https://github.com/a/b'], 'owner/name'],
  ])('exits 2 without writing anything when %s', async (_label, flags, message) => {
    const cwd = await makeTempDir('kb-cli-store-');
    const home = await makeTempDir('kb-cli-home-');

    const result = await run({ argv: ['create', ...flags], cwd, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain(message);
    expect(await pathExists(resolveKbDir(cwd))).toBe(false);
    expect(await pathExists(getRegistryPathFor(home))).toBe(false);
  });

  it('prints command help with --help alone, without the declaration flags', async () => {
    const result = await run({ argv: ['create', '--help'], cwd: await makeTempDir('kb-cli-store-') });

    expect(result.exitCode).toBe(0);
    for (const flag of ['--scope', '--kind', '--repo']) {
      expect(result.stdout).toContain(flag);
    }
  });
});

// region | Helpers

/** A stub picker that resolves to a fixed choice, standing in for the interactive default-KB prompt. */
function stubPrompt(choice: SelectKbChoice): SelectKbPrompt {
  return () => Promise.resolve(choice);
}

// endregion | Helpers
