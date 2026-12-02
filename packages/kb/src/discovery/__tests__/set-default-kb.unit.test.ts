import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { pathExists } from '../../filesystem/exists.ts';
import { makeRegistryPath, seedRegistry } from '../../test-utils/registry.ts';
import { loadKbRegistry } from '../load-registry.ts';
import { clearDefaultKb, setDefaultKb } from '../set-default-kb.ts';

describe(clearDefaultKb, () => {
  it('removes an existing default_kb', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'default_kb: coding\nkbs:\n  coding:\n    path: /abs/coding\n');

    await clearDefaultKb({ registryPath });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.defaultKb).toBeUndefined();
    expect(config.entries).toHaveLength(1);
  });

  it('preserves comments and other entries when clearing', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, '# keep me\ndefault_kb: coding\nkbs:\n  coding:\n    path: /abs/coding\n');

    await clearDefaultKb({ registryPath });

    const text = await readFile(registryPath, 'utf8');
    expect(text).toContain('# keep me');
    expect(text).not.toContain('default_kb');
  });

  it('drops a comment annotating a trailing default_kb while keeping unrelated comments', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(
      registryPath,
      '# registry header\nkbs:\n  coding:\n    path: /abs/coding\n# the chosen default\ndefault_kb: coding\n',
    );

    await clearDefaultKb({ registryPath });

    const text = await readFile(registryPath, 'utf8');
    expect(text).toContain('# registry header');
    expect(text).not.toContain('# the chosen default');
    expect(text).not.toContain('default_kb');
  });

  it('preserves the repo of an entry when clearing', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(
      registryPath,
      'default_kb: coding\nkbs:\n  coding:\n    path: /abs/coding\n    repo: owner/coding\n',
    );

    await clearDefaultKb({ registryPath });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.entries[0]?.repo).toBe('owner/coding');
  });

  it('throws when an entry declares a repo outside owner/name form', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'default_kb: coding\nkbs:\n  coding:\n    path: /abs/coding\n    repo: coding\n');

    await expect(clearDefaultKb({ registryPath })).rejects.toThrow(/repo must be a GitHub repository/);
  });

  it('is a no-op when the registry does not set a default', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs:\n  coding:\n    path: /abs/coding\n');

    await clearDefaultKb({ registryPath });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.defaultKb).toBeUndefined();
  });

  it('does not create the file when it is absent', async () => {
    const registryPath = await makeRegistryPath();

    await clearDefaultKb({ registryPath });

    expect(await pathExists(registryPath)).toBe(false);
  });
});

describe(setDefaultKb, () => {
  it('sets default_kb to a registered KB', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs:\n  coding:\n    path: /abs/coding\n');

    await setDefaultKb({ registryPath, name: 'coding' });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.defaultKb?.name).toBe('coding');
  });

  it('changes an existing default_kb', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(
      registryPath,
      'default_kb: coding\nkbs:\n  coding:\n    path: /abs/coding\n  notes:\n    path: /abs/notes\n',
    );

    await setDefaultKb({ registryPath, name: 'notes' });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.defaultKb?.name).toBe('notes');
  });

  it('preserves existing comments', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, '# my registry comment\nkbs:\n  coding:\n    path: /abs/coding\n');

    await setDefaultKb({ registryPath, name: 'coding' });

    const text = await readFile(registryPath, 'utf8');
    expect(text).toContain('# my registry comment');
  });

  it('preserves the repo of an entry when setting the default', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs:\n  coding:\n    path: /abs/coding\n    repo: owner/coding\n');

    await setDefaultKb({ registryPath, name: 'coding' });

    const config = await loadKbRegistry({ userConfigPath: registryPath });
    expect(config.defaultKb?.repo).toBe('owner/coding');
  });

  it('throws when an entry declares a repo outside owner/name form', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs:\n  coding:\n    path: /abs/coding\n    repo: coding\n');

    await expect(setDefaultKb({ registryPath, name: 'coding' })).rejects.toThrow(/repo must be a GitHub repository/);
  });

  it('throws when the name is not a registered KB', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs:\n  coding:\n    path: /abs/coding\n');

    await expect(setDefaultKb({ registryPath, name: 'missing' })).rejects.toThrow();
  });

  it('throws when the existing registry is structurally invalid', async () => {
    const registryPath = await makeRegistryPath();
    await seedRegistry(registryPath, 'kbs: not-a-mapping\n');

    await expect(setDefaultKb({ registryPath, name: 'coding' })).rejects.toThrow();
  });
});
