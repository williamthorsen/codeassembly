import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadKbRegistry } from '../../discovery/load-registry.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { getRegistryPathFor, seedRegistry } from '../../test-utils/registry.ts';
import { run } from '../run.ts';
import type { SelectKbChoice, SelectKbPrompt } from '../select-kb-prompt.ts';

const TWO_KBS = 'kbs:\n  coding:\n    path: /abs/coding\n  notes:\n    path: /abs/notes\n';

describe('kb set-default <name>', () => {
  it('sets default_kb to the named KB and confirms', async () => {
    const home = await makeSeededHome(TWO_KBS);

    const result = await run({ argv: ['set-default', 'notes'], cwd: home, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('Default knowledge base has been set to "notes".\n');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('notes');
  });

  it('exits 2 and leaves the registry unchanged when the name is not registered', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);

    const result = await run({ argv: ['set-default', 'missing'], cwd: home, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('not a registered knowledge base');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('coding');
  });

  it('sets the current default again idempotently', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);

    const result = await run({ argv: ['set-default', 'coding'], cwd: home, home });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('coding');
  });
});

describe('kb set-default --none', () => {
  it('clears default_kb and confirms', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);

    const result = await run({ argv: ['set-default', '--none'], cwd: home, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('The default knowledge base has been cleared.\n');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb).toBeUndefined();
  });

  it('succeeds when the registry does not set a default', async () => {
    const home = await makeSeededHome(TWO_KBS);

    const result = await run({ argv: ['set-default', '--none'], cwd: home, home });

    expect(result.exitCode).toBe(0);
  });

  it('exits 2 when combined with a name', async () => {
    const home = await makeSeededHome(TWO_KBS);

    const result = await run({ argv: ['set-default', 'coding', '--none'], cwd: home, home });

    expect(result.exitCode).toBe(2);
  });
});

describe('kb set-default (interactive)', () => {
  it('sets the picked KB and reports the current default to the picker', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);
    const { prompt, calledWith } = stubPrompt({ kind: 'kb', index: 1 });

    const result = await run({ argv: ['set-default'], cwd: home, home, selectKb: prompt });

    expect(result.exitCode).toBe(0);
    expect(calledWith[0]?.currentDefaultName).toBe('coding');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('notes');
  });

  it('clears the default when (none) is chosen', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);
    const { prompt } = stubPrompt({ kind: 'none' });

    const result = await run({ argv: ['set-default'], cwd: home, home, selectKb: prompt });

    expect(result.exitCode).toBe(0);
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb).toBeUndefined();
  });

  it('leaves the registry unchanged when cancelled', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`);
    const { prompt } = stubPrompt({ kind: 'cancel' });

    const result = await run({ argv: ['set-default'], cwd: home, home, selectKb: prompt });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe('No changes made.\n');
    const config = await loadKbRegistry({ userConfigPath: getRegistryPathFor(home) });
    expect(config.defaultKb?.name).toBe('coding');
  });

  it('exits 2 when stdin is not interactive (without a picker)', async () => {
    const home = await makeSeededHome(TWO_KBS);

    const result = await run({ argv: ['set-default'], cwd: home, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('not interactive');
  });
});

describe('kb set-default error and help paths', () => {
  it('exits 2 directing to kb create when the registry does not contain any KBs (name form)', async () => {
    const home = await makeTempDir('kb-setdefault-home-');

    const result = await run({ argv: ['set-default', 'coding'], cwd: home, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('kb create');
  });

  it('exits 2 directing to kb create when the registry does not contain any KBs (interactive form)', async () => {
    const home = await makeTempDir('kb-setdefault-home-');
    const { prompt } = stubPrompt({ kind: 'cancel' });

    const result = await run({ argv: ['set-default'], cwd: home, home, selectKb: prompt });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('kb create');
  });

  it('exits 2 on an unknown flag', async () => {
    const home = await makeSeededHome(TWO_KBS);

    const result = await run({ argv: ['set-default', '--bogus'], cwd: home, home });

    expect(result.exitCode).toBe(2);
  });

  it('prints command help with --help', async () => {
    const result = await run({ argv: ['set-default', '--help'], cwd: '/tmp', home: '/tmp' });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('kb set-default');
  });

  it('lists set-default in the top-level help', async () => {
    const result = await run({ argv: [], cwd: '/tmp', home: '/tmp' });

    expect(result.stdout).toContain('set-default');
  });
});

describe('kb set-default with a user-local registry', () => {
  it('exits 2 for a name that only the user-local registry registers', async () => {
    const home = await makeSeededHome(TWO_KBS, 'kbs:\n  extra:\n    path: /abs/extra\n');

    const result = await run({ argv: ['set-default', 'extra'], cwd: home, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('"extra" is not a registered knowledge base (registered: coding, notes)');
  });

  it('notes the user-local default that overrides a set', async () => {
    const home = await makeSeededHome(TWO_KBS, 'default_kb: notes\n');

    const result = await run({ argv: ['set-default', 'coding'], cwd: home, home });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('Default knowledge base has been set to "coding".');
    expect(result.stdout).toContain('kb.local.yaml sets default_kb to "notes", which overrides it on this machine.');
    const config = await loadKbRegistry({ home, userLocalConfigPath: null });
    expect(config.defaultKb?.name).toBe('coding');
  });

  it('notes the user-local default that overrides a clear', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`, 'default_kb: notes\n');

    const result = await run({ argv: ['set-default', '--none'], cwd: home, home });

    expect(result.stdout).toContain('kb.local.yaml sets default_kb to "notes"');
  });

  it('notes the user-local default that overrides an interactive (none) choice', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`, 'default_kb: notes\n');
    const { prompt } = stubPrompt({ kind: 'none' });

    const result = await run({ argv: ['set-default'], cwd: home, home, selectKb: prompt });

    expect(result.stdout).toContain('kb.local.yaml sets default_kb to "notes"');
  });

  it('omits the notice when the user-local registry agrees with the written default', async () => {
    const home = await makeSeededHome(TWO_KBS, 'default_kb: coding\n');

    const result = await run({ argv: ['set-default', 'coding'], cwd: home, home });

    expect(result.stdout).toBe('Default knowledge base has been set to "coding".\n');
  });

  it('exits 2 without writing when the user-local registry is malformed', async () => {
    const home = await makeSeededHome(`default_kb: coding\n${TWO_KBS}`, 'drop: notes\n');

    const result = await run({ argv: ['set-default', 'notes'], cwd: home, home });

    expect(result.exitCode).toBe(2);
    expect(result.stderr).toContain('invalid kb.local.yaml');
    const config = await loadKbRegistry({ home, userLocalConfigPath: null });
    expect(config.defaultKb?.name).toBe('coding');
  });
});

// region | Helpers

/**
 * Creates a temp home directory whose `kb.yaml` registry is seeded with `content`, and its `kb.local.yaml` with
 * `localContent` when given, and returns its path.
 */
async function makeSeededHome(content: string, localContent?: string): Promise<string> {
  const home = await makeTempDir('kb-setdefault-home-');
  await seedRegistry(getRegistryPathFor(home), content);
  if (localContent !== undefined) {
    await seedRegistry(join(home, '.agents', 'kb.local.yaml'), localContent);
  }
  return home;
}

/** A stub picker that returns a fixed choice and records the input with which it was called. */
function stubPrompt(choice: SelectKbChoice): { prompt: SelectKbPrompt; calledWith: { currentDefaultName?: string }[] } {
  const calledWith: { currentDefaultName?: string }[] = [];
  const prompt: SelectKbPrompt = (input) => {
    calledWith.push({
      ...(input.currentDefaultName !== undefined && { currentDefaultName: input.currentDefaultName }),
    });
    return Promise.resolve(choice);
  };
  return { prompt, calledWith };
}

// endregion | Helpers
