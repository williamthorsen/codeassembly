import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { loadKbRegistry, tryLoadKbRegistry } from '../load-registry.ts';

// Mock `readFile` with a passthrough to the real implementation so that most tests
// hit disk normally; the empty-message test overrides it per-call.
vi.mock('node:fs/promises', async () => {
  const actual = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises');
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

const MERGE_DIR = join(import.meta.dirname, 'fixtures', 'config-merge');
const HOME = join(MERGE_DIR, 'home');
const PROJECT = join(MERGE_DIR, 'project');

describe(loadKbRegistry, () => {
  it('returns an empty config when neither registry file exists', async () => {
    const config = await loadKbRegistry({ home: '/no/such/home', projectDir: '/no/such/project' });

    expect(config.entries).toEqual([]);
    expect(config.sources).toEqual({});
  });

  it('loads only the user registry when the options omit a project directory', async () => {
    const config = await loadKbRegistry({ home: join(MERGE_DIR, 'only-user-home') });

    expect(config.entries).toHaveLength(1);
    expect(config.entries[0]?.name).toBe('solo');
    expect(config.entries[0]?.source).toBe('user');
    expect(config.sources.user).toBeDefined();
    expect(config.sources.project).toBeUndefined();
  });

  it('loads only the project registry when the user registry file is absent', async () => {
    const config = await loadKbRegistry({
      home: '/no/such/home',
      projectDir: join(MERGE_DIR, 'only-project'),
    });

    expect(config.entries).toHaveLength(1);
    expect(config.entries[0]?.name).toBe('solo');
    expect(config.entries[0]?.source).toBe('project');
  });

  it('replaces a user entry with the project entry of the same name', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const shared = config.entries.find((entry) => entry.name === 'shared');

    expect(shared?.source).toBe('project');
    expect(shared?.description).toBe('Project-local override of the shared KB');
  });

  it('appends a project-only entry without a user counterpart', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });

    expect(config.entries.map((entry) => entry.name).toSorted()).toEqual(['project-only', 'shared', 'user-only']);
  });

  it('loads in_default_scope onto the entry as inDefaultScope', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const byName = new Map(config.entries.map((entry) => [entry.name, entry]));

    expect(byName.get('user-only')?.inDefaultScope).toBe(true);
    expect(byName.get('project-only')?.inDefaultScope).toBe(false);
  });

  it('omits inDefaultScope from an entry that does not declare in_default_scope', async () => {
    const config = await loadKbRegistry({ home: join(MERGE_DIR, 'only-user-home') });

    expect(config.entries[0]).not.toHaveProperty('inDefaultScope');
  });

  it('loads repo onto the entry', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const userOnly = config.entries.find((entry) => entry.name === 'user-only');

    expect(userOnly?.repo).toBe('example-owner/user-only-kb');
  });

  it('omits repo from an entry that does not declare it', async () => {
    const config = await loadKbRegistry({ home: join(MERGE_DIR, 'only-user-home') });

    expect(config.entries[0]).not.toHaveProperty('repo');
  });

  it('drops the user in_default_scope when a project entry of the same name omits it', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const shared = config.entries.find((entry) => entry.name === 'shared');

    expect(shared).not.toHaveProperty('inDefaultScope');
  });

  it('resolves a relative path against the registry file directory', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const projectOnly = config.entries.find((entry) => entry.name === 'project-only');

    expect(projectOnly?.path).toBe(resolve(PROJECT, '.agents', 'project-only-kb'));
  });

  it('expands a leading tilde path against the home directory', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });
    const userOnly = config.entries.find((entry) => entry.name === 'user-only');

    expect(userOnly?.path).toBe(join(HOME, 'user-only-kb'));
  });

  it('resolves default_kb with the project value taking precedence over the user value', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });

    expect(config.defaultKb?.name).toBe('project-only');
    expect(config.defaultKb?.source).toBe('project');
  });

  it('leaves defaultKb undefined when default_kb is not set in either registry', async () => {
    const config = await loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'only-project') });

    expect(config.defaultKb).toBeUndefined();
  });

  it('resolves feedback_kb with the project value taking precedence over the user value', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: PROJECT });

    expect(config.feedbackKb?.name).toBe('shared');
    expect(config.feedbackKb?.source).toBe('project');
  });

  it('resolves the user feedback_kb when the project registry does not set one', async () => {
    const config = await loadKbRegistry({ home: HOME, projectDir: join(MERGE_DIR, 'only-project') });

    expect(config.feedbackKb?.name).toBe('user-only');
    expect(config.feedbackKb?.path).toBe(join(HOME, 'user-only-kb'));
  });

  it('leaves feedbackKb undefined when feedback_kb is not set in either registry', async () => {
    const config = await loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'only-project') });

    expect(config.feedbackKb).toBeUndefined();
  });

  it('throws when a tilde path is used but the home directory is empty', async () => {
    await expect(loadKbRegistry({ home: '', projectDir: join(MERGE_DIR, 'tilde-project') })).rejects.toThrow(
      /HOME is not set/,
    );
  });

  it('throws naming the source file when default_kb does not match any registered KB', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'unresolvable-default') }),
    ).rejects.toThrow(/unresolvable-default.*default_kb "nonexistent" does not match any registered KB/s);
  });

  it('throws naming the source file when feedback_kb does not match any registered KB', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'unresolvable-feedback') }),
    ).rejects.toThrow(/unresolvable-feedback.*feedback_kb "nonexistent" does not match any registered KB/s);
  });

  it('throws naming the user file when a user feedback_kb does not match any registered KB', async () => {
    await expect(
      loadKbRegistry({ userConfigPath: join(MERGE_DIR, 'unresolvable-feedback', '.agents', 'kb.yaml'), home: HOME }),
    ).rejects.toThrow(/unresolvable-feedback.*feedback_kb "nonexistent"/s);
  });

  it('throws naming the source file when a registry contains malformed YAML', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'yaml.malformed') }),
    ).rejects.toThrow(/yaml\.malformed.*kb\.yaml: malformed YAML:/s);
  });

  it('attaches the YAML parse failure as the cause', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'yaml.malformed') }),
    ).rejects.toHaveProperty('cause', expect.any(Error));
  });

  it('throws naming the source file when in_default_scope is not a boolean', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'non-boolean-scope') }),
    ).rejects.toThrow(/non-boolean-scope.*kb\.yaml: invalid kb\.yaml:/s);
  });

  it('throws naming the source file and the form when repo is not in owner/name form', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'invalid-repo') }),
    ).rejects.toThrow(
      /invalid-repo.*kb\.yaml: invalid kb\.yaml: repo must be a GitHub repository in the form owner\/name/s,
    );
  });

  it('throws naming the source file when a registry entry omits its required path', async () => {
    await expect(
      loadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'bad-structure') }),
    ).rejects.toThrow(/bad-structure.*kb\.yaml: invalid kb\.yaml:/s);
  });
});

describe(tryLoadKbRegistry, () => {
  it('returns the merged config without an error for a valid registry', async () => {
    const result = await tryLoadKbRegistry({ home: HOME, projectDir: PROJECT });

    expect(result.error).toBeUndefined();
    expect(result.config.entries.map((entry) => entry.name).toSorted()).toEqual([
      'project-only',
      'shared',
      'user-only',
    ]);
  });

  it('returns an empty config without an error when neither registry file exists', async () => {
    const result = await tryLoadKbRegistry({ home: '/no/such/home', projectDir: '/no/such/project' });

    expect(result.error).toBeUndefined();
    expect(result.config.entries).toEqual([]);
    expect(result.config.sources).toEqual({});
  });

  it('captures the error and degrades to an empty config for a malformed file', async () => {
    const result = await tryLoadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'yaml.malformed') });

    expect(result.error).toMatch(/malformed YAML:/);
    expect(result.config).toEqual({ entries: [], sources: {} });
  });

  it('describes a thrown error with an empty message by its class rather than as an empty string', async () => {
    // eslint-disable-next-line unicorn/error-message -- the empty message is the condition under test.
    vi.mocked(readFile).mockRejectedValueOnce(new Error(''));

    const result = await tryLoadKbRegistry({ home: HOME, projectDir: PROJECT });

    expect(result.error).toBe('Error');
  });

  it('captures the error for a schema violation', async () => {
    const result = await tryLoadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'bad-structure') });

    expect(result.error).toMatch(/invalid kb\.yaml:/);
    expect(result.config.entries).toEqual([]);
  });

  it('captures the error for a non-boolean in_default_scope', async () => {
    const result = await tryLoadKbRegistry({ home: '/no/such/home', projectDir: join(MERGE_DIR, 'non-boolean-scope') });

    expect(result.error).toMatch(/invalid kb\.yaml:/);
    expect(result.config.entries).toEqual([]);
  });

  it('captures the error for an unresolvable default_kb', async () => {
    const result = await tryLoadKbRegistry({
      home: '/no/such/home',
      projectDir: join(MERGE_DIR, 'unresolvable-default'),
    });

    expect(result.error).toMatch(/default_kb "nonexistent" does not match any registered KB/);
    expect(result.config.entries).toEqual([]);
  });

  it('captures the error for a non-ENOENT read failure', async () => {
    // Point `userConfigPath` at an existing directory; reading it yields EISDIR, a read failure that is not ENOENT
    // and so must be captured rather than treated as an absent file.
    const result = await tryLoadKbRegistry({ userConfigPath: MERGE_DIR, home: '/no/such/home' });

    expect(result.error).toBeDefined();
    expect(result.config.entries).toEqual([]);
  });
});
