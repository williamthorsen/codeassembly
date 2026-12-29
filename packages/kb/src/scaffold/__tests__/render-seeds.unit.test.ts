import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { format, resolveConfig } from 'prettier';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

import { defaultKbConfig } from '../../config/default-config.ts';
import { loadKbConfig } from '../../config/load-config.ts';
import {
  CI_WORKFLOW_FILE,
  EDITORCONFIG_FILE,
  LEFTHOOK_FILE,
  MEMEX_ASSERTIONS_DIR,
  MEMEX_SOURCES_DIR,
  PRETTIER_CONFIG_FILE,
  SOURCES_DIR,
} from '../../layout/index.ts';
import { renderNote } from '../../note-io/write-note.ts';
import { loadAliases } from '../../tags/load-aliases.ts';
import { makeKbRoot } from '../../test-utils/kb-root.ts';
import { makeTempDir } from '../../test-utils/make-temp-dir.ts';
import { readShippedSchemaFiles } from '../../test-utils/shipped-schemas.ts';
import { writeFiles } from '../../test-utils/write-files.ts';
import {
  canonicalMemexPrettierConfig,
  canonicalPrettierConfig,
  renderAliasesSeed,
  renderCiWorkflowSeed,
  renderClaudeMemorySeed,
  renderConfigSeed,
  renderEditorconfigSeed,
  renderGitignoreSeed,
  renderLefthookSeed,
  renderMemexPrettierSeed,
  renderPreferencesSeed,
  renderPrettierSeed,
  renderReadmeSeed,
  renderSourcesGitattributesSeed,
  SHARED_CHECKS_REF,
  SHARED_CHECKS_REPO,
  SHARED_CHECKS_REPO_URL,
  SHARED_CI_WORKFLOW_PATH,
  SHARED_HOOKS_CONFIG_PATH,
} from '../render-seeds.ts';

describe(renderClaudeMemorySeed, () => {
  it('imports the repository-root AGENTS.md from the .claude/ directory', () => {
    expect(renderClaudeMemorySeed()).toContain('\n@../AGENTS.md\n');
  });
});

describe(renderPreferencesSeed, () => {
  it('declares the store name as the project slug with a # ticket prefix', () => {
    expect(parse(renderPreferencesSeed({ name: 'notes-kb' }))).toEqual({
      project: { slug: 'notes-kb', ticket_ref_prefix: '#' },
    });
  });

  it('quotes a name that YAML would otherwise misread', () => {
    expect(parse(renderPreferencesSeed({ name: 'yes: #1' }))).toEqual({
      project: { slug: 'yes: #1', ticket_ref_prefix: '#' },
    });
  });
});

describe(renderReadmeSeed, () => {
  it('titles the README with the store name and states the declared scope', () => {
    const readme = renderReadmeSeed({ name: 'notes-kb', declaration: { scope: 'Notes on cooking.' } });

    expect(readme).toMatch(/^# notes-kb\n\nNotes on cooking\.\n\n/);
  });

  it('omits the scope paragraph when the store declares none', () => {
    expect(renderReadmeSeed({ name: 'notes-kb' })).toMatch(/^# notes-kb\n\nA knowledge base managed with \[kb\]/);
  });
});

describe(renderConfigSeed, () => {
  it('produces a fully-commented config that loads back to the default config', async () => {
    const kbRoot = await makeKbRoot({ config: renderConfigSeed() });

    const config = await loadKbConfig({ kbRoot });

    expect(config).toEqual(defaultKbConfig);
  });

  it('writes a project declaration that loads back with the default config', async () => {
    const declaration = {
      scope: 'Notes: the kb package.',
      kind: 'project',
      repo: 'williamthorsen/codeassembly',
    } as const;
    const kbRoot = await makeKbRoot({ config: renderConfigSeed({ declaration }) });

    expect(await loadKbConfig({ kbRoot })).toEqual({ ...defaultKbConfig, ...declaration });
  });

  it('writes a domain declaration without a repo', async () => {
    const kbRoot = await makeKbRoot({
      config: renderConfigSeed({ declaration: { scope: 'Cooking.', kind: 'domain' } }),
    });

    expect(await loadKbConfig({ kbRoot })).toEqual({ ...defaultKbConfig, scope: 'Cooking.', kind: 'domain' });
  });

  it('documents the default target and exclude patterns', () => {
    const seed = renderConfigSeed();

    for (const pattern of [...defaultKbConfig.targets, ...defaultKbConfig.exclude]) {
      expect(seed).toContain(pattern);
    }
  });
});

describe(renderAliasesSeed, () => {
  it('produces an aliases stub that loads to an empty map', async () => {
    const kbRoot = await makeKbRoot({ aliases: renderAliasesSeed() });

    const aliases = await loadAliases({ kbRoot });

    expect(aliases.size).toBe(0);
  });
});

describe(renderCiWorkflowSeed, () => {
  it('calls the shared workflow at the shared ref as its one job', () => {
    const parsed: unknown = parse(renderCiWorkflowSeed());

    expect(parsed).toMatchObject({
      jobs: { checks: { uses: `${SHARED_CHECKS_REPO}/${SHARED_CI_WORKFLOW_PATH}@${SHARED_CHECKS_REF}` } },
    });
  });

  it("is left unchanged by Prettier under the store's formatting config", async () => {
    await expectUnchangedByPrettier(CI_WORKFLOW_FILE, renderCiWorkflowSeed());
  });
});

describe(renderEditorconfigSeed, () => {
  it('supplies the width, indent, and line endings that Prettier resolves', async () => {
    const storePath = await makeSeededStore();

    const resolved = await resolveConfig(join(storePath, 'note.md'), { editorconfig: true });

    // Prettier maps these from `.editorconfig` rather than from `.prettierrc.yaml`, which lets one file serve
    // the editor and the formatter alike. Without it the width would fall back to Prettier's default of 80.
    expect(resolved).toMatchObject({ endOfLine: 'lf', printWidth: 120, tabWidth: 2, useTabs: false });
  });
});

describe(renderGitignoreSeed, () => {
  it('ignores the Obsidian, OS, local-only, and installed-tool paths that every store shares', () => {
    const entries = renderGitignoreSeed()
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'));

    expect(entries).toEqual(['.obsidian/', '.DS_Store', 'local/', '*.local.md', 'node_modules/']);
  });
});

describe(renderSourcesGitattributesSeed, () => {
  it('unsets the text attribute for every file in the sources directory', () => {
    const entries = renderSourcesGitattributesSeed()
      .split('\n')
      .filter((line) => line !== '' && !line.startsWith('#'));

    expect(entries).toEqual(['* -text']);
  });
});

describe(renderLefthookSeed, () => {
  it('loads the shared hook config from the shared repository at the shared ref', () => {
    const parsed: unknown = parse(renderLefthookSeed());

    expect(parsed).toEqual({
      remotes: [
        {
          git_url: SHARED_CHECKS_REPO_URL,
          ref: SHARED_CHECKS_REF,
          refetch_frequency: '1h',
          configs: [SHARED_HOOKS_CONFIG_PATH],
        },
      ],
    });
  });

  it("is left unchanged by Prettier under the store's formatting config", async () => {
    await expectUnchangedByPrettier(LEFTHOOK_FILE, renderLefthookSeed());
  });
});

describe(renderPrettierSeed, () => {
  it('produces a commented config that parses back to the canonical options', () => {
    const parsed: unknown = parse(renderPrettierSeed());

    expect(parsed).toEqual(canonicalPrettierConfig);
  });

  it('emits options that Prettier reads back unchanged', async () => {
    const storePath = await makeSeededStore();

    const resolved = await resolveConfig(join(storePath, 'note.md'));

    // `stringify` emits a bare `off`, which YAML 1.1 would read as boolean false and Prettier would then reject.
    expect(resolved).toEqual({ embeddedLanguageFormatting: 'off' });
  });

  it('leaves a source record unformatted while still formatting an assertion', async () => {
    const storePath = await makeSeededStore();
    const unformatted = '---\ntitle: x\n---\n\n*  messy   list\n+ item\n';

    const formatAt = async (relativePath: string): Promise<string> => {
      const filepath = join(storePath, relativePath);
      return format(unformatted, { ...(await resolveConfig(filepath, { editorconfig: true })), filepath });
    };

    expect(await formatAt(`${SOURCES_DIR}/source-abc.md`)).toBe(unformatted);
    expect(await formatAt('content/assertions/a.md')).not.toBe(unformatted);
  });

  it('leaves a note written by the note writer byte-identical, and formats idempotently', async () => {
    const storePath = await makeSeededStore();
    const notePath = join(storePath, 'note.md');
    const note = await readFile(notePath, 'utf8');
    const options = { ...(await resolveConfig(notePath, { editorconfig: true })), filepath: notePath };

    const formatted = await format(note, options);

    expect(formatted).toBe(note);
    expect(await format(formatted, options)).toBe(formatted);
  });

  it('leaves an empty-body note written by the note writer byte-identical', async () => {
    await expectUnchangedByPrettier('empty.md', renderNote({ recordType: 'event', summary: 'a glitch' }, ''));
  });
});

describe(renderMemexPrettierSeed, () => {
  it('produces a commented config that parses back to the memex options', () => {
    expect(parse(renderMemexPrettierSeed())).toEqual(canonicalMemexPrettierConfig);
  });

  it('leaves a source record and the schema copies unformatted by Prettier while formatting an assertion', async () => {
    const storePath = await makeTempDir('kb-memex-prettier-');
    const schemas = await readShippedSchemaFiles();
    await writeFiles(storePath, {
      [EDITORCONFIG_FILE]: renderEditorconfigSeed(),
      [PRETTIER_CONFIG_FILE]: renderMemexPrettierSeed(),
      ...schemas,
    });
    const unformatted = '---\ntitle: x\n---\n\n*  messy   list\n+ item\n';
    const formatAt = async (relativePath: string, content: string): Promise<string> => {
      const filepath = join(storePath, relativePath);
      return format(content, { ...(await resolveConfig(filepath, { editorconfig: true })), filepath });
    };

    expect(await formatAt(`${MEMEX_SOURCES_DIR}/re-x--01M8Z0000000000000000000AB.md`, unformatted)).toBe(unformatted);
    expect(await formatAt(`${MEMEX_ASSERTIONS_DIR}/a--01M8Z0000000000000000000AB.md`, unformatted)).not.toBe(
      unformatted,
    );
    for (const [path, content] of Object.entries(schemas)) {
      expect(await formatAt(path, content)).toBe(content);
    }
  });
});

// region | Helpers

/** Asserts that Prettier, resolving its options in a seeded store, leaves `content` at `path` byte-identical. */
async function expectUnchangedByPrettier(path: string, content: string): Promise<void> {
  const storePath = await makeSeededStore();
  const filepath = join(storePath, path);
  const options = { ...(await resolveConfig(filepath, { editorconfig: true })), filepath };

  expect(await format(content, options)).toBe(content);
}

/**
 * Creates a temp store containing both rendered formatting seeds and one note whose `tags` list exceeds the print
 * width.
 */
async function makeSeededStore(): Promise<string> {
  const storePath = await makeTempDir('kb-prettier-');
  await writeFile(join(storePath, EDITORCONFIG_FILE), renderEditorconfigSeed());
  await writeFile(join(storePath, PRETTIER_CONFIG_FILE), renderPrettierSeed());
  const fields = {
    recordType: 'event',
    id: '01KTNR3NGMJ89D6YJTNJCD091A',
    tags: [
      'guidance-refinement',
      'code-style',
      'function-descriptions',
      'declarative-voice',
      'function-ordering',
      'ambiguous-guidance',
      'frontmatter-round-trip',
    ],
  };
  await writeFile(join(storePath, 'note.md'), renderNote(fields, 'A body paragraph.\n'));
  return storePath;
}

// endregion | Helpers
