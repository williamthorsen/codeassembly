import { stringify } from 'yaml';

import type { KbDeclaredKeys } from '../config/config-schema.ts';
import { defaultKbConfig } from '../config/default-config.ts';
import { CLAUDE_MEMORY_FILE, MEMEX_SOURCES_DIR, SOURCES_DIR } from '../layout/index.ts';

// Renders the textual contents of a store's seed files. A value that kb also defines as a constant is serialized from
// it, so a generated store can never drift from the bundled default; the explanatory comment prose and the
// `.editorconfig`, `.gitignore`, `lefthook.yml`, and CI workflow bodies are hand-authored.

const ALIASES_HEADER = `# Tag aliases for this knowledge store.
#
# Map each canonical tag to the aliases that should resolve to it, for example:
#   aliases:
#     typescript: [ts, type-script]
# The \`aliases:\` key is required even when empty.
`;

const CONFIG_HEADER = `# Configuration for this knowledge store.
#
# \`scope\` and \`kind\` declare what the store is for, and \`kb check\` warns until both are declared. \`scope\` is one
# sentence stating what belongs in the store. \`kind\` is \`project\` for a store that serves one repository, which
# \`repo\` names as \`owner/name\`, or \`domain\` for a store that covers a subject area.
#
# Every other key is optional and falls back to the default shown commented below; uncomment and edit to override.
# \`targets\` selects which notes \`kb check\` enumerates and \`exclude\` removes matches; patterns are
# slash-separated and relative to the store root. \`visibility\` declares what the notes may disclose: \`shared\`
# means that every note is written to be publishable, whether or not the store has a remote yet; \`private\` means
# that a note may contain detail that must never leave the author. It decides what may link into the store: A
# \`[[store:Note title]]\` link resolves only into a store as shareable as its own or more so. A \`shared\` store must
# also declare its domains in \`.kb/taxonomy.yaml\`, which \`kb check\` reports as \`taxonomy.missing\` until it does.
#
`;

const EDITORCONFIG_SEED = `root = true

[*]
charset = utf-8
end_of_line = lf
indent_size = 2
indent_style = space
insert_final_newline = true
max_line_length = 120
trim_trailing_whitespace = true

[*.md]
trim_trailing_whitespace = false
`;

const GITIGNORE_SEED = `# Paths that this knowledge store's repository leaves untracked.

# Obsidian's per-machine workspace state.
.obsidian/

# Operating-system metadata.
.DS_Store

# Notes kept on this machine alone. \`kb check\` and Prettier skip what git ignores, so removing these entries brings
# the notes under both.
local/
*.local.md

# Tools installed for this store.
node_modules/
`;

const SOURCES_GITATTRIBUTES_SEED = `# Git attributes for this knowledge store's source records.
#
# Each source record stores an external document verbatim, with a digest of its bytes. \`-text\` keeps git from
# converting the document's line endings on commit or checkout (\`core.autocrlf\`, or \`text=auto\` at the store
# root), which would change the bytes and fail \`kb check\` in every clone.
* -text
`;

/**
 * The formatting options that every store sets and that `.editorconfig` cannot express. Defined here rather than in
 * the seed prose, so that the file that a store receives cannot diverge from the value that kb documents. See
 * {@link renderPrettierSeed}'s header for what it prevents.
 */
export const canonicalPrettierConfig = buildPrettierConfig(SOURCES_DIR);

/** The formatting options of {@link canonicalPrettierConfig}, for a store in the memex layout. */
export const canonicalMemexPrettierConfig = buildPrettierConfig(MEMEX_SOURCES_DIR);

/** Renders `.kb/tag-aliases.yaml`: an empty `aliases: {}` map under an explanatory header. */
export function renderAliasesSeed(): string {
  return `${ALIASES_HEADER}aliases: {}\n`;
}

/**
 * Renders `.github/workflows/code-quality.yaml`: a stub whose one job calls the reusable workflow that every store
 * shares.
 */
export function renderCiWorkflowSeed(): string {
  return `# yaml-language-server: $schema=https://json.schemastore.org/github-workflow.json
name: Code quality checks

# The checks that every knowledge store shares run in the workflow that the job below calls, so that a version bump
# reaches this store without a change here. \`kb scaffold --force\` replaces this file: Put CI of this store's own in a
# workflow file of its own.

on:
  push:
    branches:
      - main

  pull_request:
    branches:
      - main

  workflow_dispatch: {}

concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true

permissions:
  contents: read

jobs:
  checks:
    uses: ${SHARED_CHECKS_REPO}/${SHARED_CI_WORKFLOW_PATH}@${SHARED_CHECKS_REF}
`;
}

/**
 * Renders `.claude/CLAUDE.md`: an import of the repository-root `AGENTS.md`, resolved from the file's own directory.
 */
export function renderClaudeMemorySeed(): string {
  const depth = CLAUDE_MEMORY_FILE.split('/').length - 1;
  return `# CLAUDE.md\n\n@${'../'.repeat(depth)}AGENTS.md\n`;
}

/**
 * Renders `.kb/config.yaml`: the declared keys of `declaration`, when there are any, as live keys, followed by a
 * commented stub whose example values are the live `defaultKbConfig`.
 */
export function renderConfigSeed(input: { declaration?: KbDeclaredKeys } = {}): string {
  const ordered = orderDeclaration(input.declaration ?? {});
  const declared = Object.keys(ordered).length === 0 ? '' : `${stringify(ordered)}\n`;
  return `${CONFIG_HEADER}${declared}${commentBlock(stringify(defaultKbConfig))}\n`;
}

/** Renders `.editorconfig`: the editor and formatter settings that every store shares. */
export function renderEditorconfigSeed(): string {
  return EDITORCONFIG_SEED;
}

/** Renders `.gitignore`: the untracked paths that every store shares, each group under a comment saying why. */
export function renderGitignoreSeed(): string {
  return GITIGNORE_SEED;
}

/**
 * Renders the `.gitattributes` of the folder of source records: an attribute that keeps git from converting a source
 * record's line endings.
 */
export function renderSourcesGitattributesSeed(): string {
  return SOURCES_GITATTRIBUTES_SEED;
}

/** Renders `lefthook.yml`: a stub that loads the git hooks that every store shares from the shared repository. */
export function renderLefthookSeed(): string {
  return `# Git hooks for this knowledge store.
#
# The hooks that every knowledge store shares are loaded from the remote config below, so that a version bump reaches
# this store without a change here. Run \`lefthook install\` once in each clone to enable them. \`kb scaffold\` refreshes
# lefthook's copy of the shared hooks in a clone where they are installed, and lefthook refetches them hourly
# otherwise. \`kb scaffold --force\` replaces this file: Put hooks of this store's own in \`lefthook-local.yml\`, which
# lefthook merges with this file.

remotes:
  - git_url: ${SHARED_CHECKS_REPO_URL}
    ref: ${SHARED_CHECKS_REF}
    refetch_frequency: 1h
    configs:
      - ${SHARED_HOOKS_CONFIG_PATH}
`;
}

/**
 * Renders `.agents/preferences.yaml`: the project slug, which the agent skills use to place their artifacts, and the
 * `#` with which they render a GitHub issue reference.
 */
export function renderPreferencesSeed(input: { name: string }): string {
  const preferences = { project: { slug: input.name, ticket_ref_prefix: '#' } };
  return `# yaml-language-server: $schema=${PREFERENCES_SCHEMA_URL}\n${stringify(preferences)}`;
}

/** Renders a memex store's `.prettierrc.yaml`, as {@link renderPrettierSeed} does for a legacy store. */
export function renderMemexPrettierSeed(): string {
  return `${buildPrettierHeader(MEMEX_SOURCES_DIR)}${stringify(canonicalMemexPrettierConfig)}`;
}

/** Renders `.prettierrc.yaml`: the canonical formatting option under a header explaining why it is set. */
export function renderPrettierSeed(): string {
  return `${buildPrettierHeader(SOURCES_DIR)}${stringify(canonicalPrettierConfig)}`;
}

/** Renders `README.md`: a title from the store's name and the scope that it declares, if any. */
export function renderReadmeSeed(input: { name: string; declaration?: KbDeclaredKeys }): string {
  const scope = input.declaration?.scope === undefined ? '' : `${input.declaration.scope}\n\n`;
  return `# ${input.name}\n\n${scope}A knowledge base managed with [kb](${KB_PACKAGE_URL}).\n`;
}

/** The JSON schema of `.agents/preferences.yaml`, published by the guidance library that reads the file. */
export const PREFERENCES_SCHEMA_URL =
  'https://github.com/williamthorsen/codeassembly-guidance/raw/main/packages/guidance/src/schemas/preferences.v1.json';

/**
 * The `owner/name` of the repository that holds the hooks and CI that every store shares. It must stay public, so that
 * a private store can reach it.
 */
export const SHARED_CHECKS_REPO = 'williamthorsen/codeassembly';

/** The clone URL of {@link SHARED_CHECKS_REPO}. */
export const SHARED_CHECKS_REPO_URL = `https://github.com/${SHARED_CHECKS_REPO}`;

/** The kb package's page in {@link SHARED_CHECKS_REPO}, which a store's README links. */
export const KB_PACKAGE_URL = `${SHARED_CHECKS_REPO_URL}/tree/main/packages/kb`;

/** The ref of {@link SHARED_CHECKS_REPO} from which every store loads the shared hooks and CI. */
export const SHARED_CHECKS_REF = 'main';

/** The reusable workflow that runs the shared checks in CI, relative to the shared repository's root. */
export const SHARED_CI_WORKFLOW_PATH = '.github/workflows/kb-checks.yaml';

/** The lefthook config that runs the shared checks as git hooks, relative to the shared repository's root. */
export const SHARED_HOOKS_CONFIG_PATH = 'packages/kb/lefthook/kb-hooks.yml';

// region | Helpers

/** Builds the formatting options that leave the source records in `sourcesDir` unformatted. */
function buildPrettierConfig(sourcesDir: string) {
  return {
    embeddedLanguageFormatting: 'off',
    overrides: [{ files: `${sourcesDir}/**`, options: { requirePragma: true } }],
  };
}

/**
 * Builds the header of `.prettierrc.yaml`, naming the folder of source records that its override leaves unformatted.
 */
function buildPrettierHeader(sourcesDir: string): string {
  return `# Formatting configuration for this knowledge store.
#
# Neither option here is stylistic. Each prevents a specific failure, so read this before removing one.
#
# \`embeddedLanguageFormatting: off\` leaves a note's YAML frontmatter unformatted. Formatted, a long \`tags\` or
# \`addressed-by\` list breaks across several lines, which the note writer puts back onto one the next time it writes
# the note. The formatter and the writer would rewrite each other's output without end.
#
# The override leaves the source records in \`${sourcesDir}/\` unformatted. Each one stores an external document
# verbatim, with a digest of its bytes, so formatting it would change the evidence and fail \`kb check\`.
#
# Width, indentation, and line endings are set in \`.editorconfig\`, which Prettier reads and every editor reads too.
#
`;
}

/** Prefixes every line with a YAML comment marker, emitting a bare `#` for blank lines. */
function commentBlock(text: string): string {
  return text
    .trimEnd()
    .split('\n')
    .map((line) => (line === '' ? '#' : `# ${line}`))
    .join('\n');
}

/** Orders the declared keys as a reader meets them: what the store holds, then what kind of store it is. */
function orderDeclaration(declaration: KbDeclaredKeys): KbDeclaredKeys {
  return {
    ...(declaration.scope !== undefined && { scope: declaration.scope }),
    ...(declaration.kind !== undefined && { kind: declaration.kind }),
    ...(declaration.repo !== undefined && { repo: declaration.repo }),
  };
}

// endregion | Helpers
