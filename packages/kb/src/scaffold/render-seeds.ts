import { stringify } from 'yaml';

import { defaultKbConfig, type KbDeclaredKeys } from '../config/config-schema.ts';

// Renders the textual contents of a store's seed files. A value that kb also defines as a constant is serialized from
// it, so a generated store can never drift from the bundled default; the explanatory comment prose and the
// `.editorconfig` and `.gitignore` bodies are hand-authored.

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
# \`[[store:Note title]]\` link resolves only into a store as shareable as its own or more so.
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

const PRETTIER_HEADER = `# Formatting configuration for this knowledge store.
#
# The single option here is not stylistic. It prevents a specific failure, so read this before removing it.
#
# \`embeddedLanguageFormatting: off\` leaves a note's YAML frontmatter unformatted. Formatted, a long \`tags\` or
# \`addressed-by\` list breaks across several lines, which the note writer puts back onto one the next time it writes
# the note. The formatter and the writer would rewrite each other's output without end.
#
# Width, indentation, and line endings are set in \`.editorconfig\`, which Prettier reads and every editor reads too.
#
`;

/**
 * The formatting option that every store sets and that `.editorconfig` cannot express. Defined here rather than in
 * the seed prose, so that the file that a store receives cannot diverge from the value that kb documents. See
 * {@link renderPrettierSeed}'s header for what it prevents.
 */
export const canonicalPrettierConfig = {
  embeddedLanguageFormatting: 'off',
};

/** Renders `.kb/tag-aliases.yaml`: an empty `aliases: {}` map under an explanatory header. */
export function renderAliasesSeed(): string {
  return `${ALIASES_HEADER}aliases: {}\n`;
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

/** Renders `.prettierrc.yaml`: the canonical formatting option under a header explaining why it is set. */
export function renderPrettierSeed(): string {
  return `${PRETTIER_HEADER}${stringify(canonicalPrettierConfig)}`;
}

/** The repository that holds the hooks and CI that every store shares; it must stay public for stores to reach it. */
export const SHARED_CHECKS_REPO_URL = 'https://github.com/williamthorsen/codeassembly';

/** The ref of {@link SHARED_CHECKS_REPO_URL} from which every store loads the shared hooks and CI. */
export const SHARED_CHECKS_REF = 'main';

/** The reusable workflow that runs the shared checks in CI, relative to the shared repository's root. */
export const SHARED_CI_WORKFLOW_PATH = '.github/workflows/kb-checks.yaml';

/** The lefthook config that runs the shared checks as git hooks, relative to the shared repository's root. */
export const SHARED_HOOKS_CONFIG_PATH = 'packages/kb/lefthook/kb-hooks.yml';

// region | Helpers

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
