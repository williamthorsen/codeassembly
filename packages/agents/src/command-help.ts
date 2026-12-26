import { HARNESS_ARG_LIST } from './parse-args.ts';

/** The commands that the CLI dispatches, each of which has help of its own. */
export const COMMAND_NAMES = [
  'bundle-helpers',
  'generate',
  'init',
  'install',
  'library',
  'sizes',
  'status',
  'sync',
  'uninstall',
  'validate',
] as const;

export type CommandName = (typeof COMMAND_NAMES)[number];

/** Each command's own help, keyed by command name. */
const COMMAND_HELP: Readonly<Record<CommandName, string>> = {
  'bundle-helpers': `Usage: codeassembly bundle-helpers [--content <dir>] [--check]

Bundle the helpers that a content root's manifest declares. Needs the optional esbuild peer dependency.

Options:
  --content <dir>  Content root to act on; defaults to codeassembly.content in ./package.json
  --check          Write nothing, and fail when a bundle in the working tree differs from a fresh build, is missing,
                   or is tracked but does not have a helper
  --help, -h       Show this help message

Examples:
  codeassembly bundle-helpers
  codeassembly bundle-helpers --check`,
  generate: `Usage: codeassembly generate <target> [--force]

Generate a configuration file.

Targets:
  label-map   Generate .meta/label-map.json with type and scope mappings; the scopes
              are the workspaces that pnpm-workspace.yaml declares, or the
              directories under packages/ when it declares none; root is the
              only scope when its packages list matches no workspace

Options:
  --force      Overwrite an existing file
  --help, -h   Show this help message

Examples:
  codeassembly generate label-map
  codeassembly generate label-map --force`,
  init: `Usage: codeassembly init [--global] [--dry-run]

Scaffold .agents/codeassembly.yaml for this project, seeded with an empty rulebooks declaration. Refuses to overwrite
an existing file.

Options:
  --global     Scaffold the user-global ~/.agents/codeassembly.yaml instead, which declares nothing until a source and
               a collection are uncommented in it
  --dry-run    Report what init would create, and write nothing
  --help, -h   Show this help message

Examples:
  codeassembly init
  codeassembly init --global`,
  install: `Usage: codeassembly install [options]

Install harness guidance files and scripts into the home harness directories from the sources that the home
declaration (~/.agents/codeassembly.yaml) declares.

Options:
  --harness <name>   Target harness: ${HARNESS_ARG_LIST} (default: all)
  --link             Use symlinks instead of copies
  --force            Overwrite or remove modified files
  --dry-run          Show what would be done without making changes
  --override-writer  Write the home domain from an installation not designated by \`home-writer\`
  --help, -h         Show this help message

Examples:
  codeassembly install
  codeassembly install --harness claude --dry-run`,
  library: `Usage: codeassembly library <subcommand> [options]

Inspect the declared sources of guidance.

Subcommands:
  list                     List the artifacts (rulebooks, skills, subagents, collections) of every declared source,
                           marking those that a higher-precedence source shadows
  show-collection <slug>   Show the source from which a collection resolves, its declared members, and every
                           rulebook, skill, and subagent that declaring it deploys

Options:
  --global     Read the sources declared by the home chain (~/.agents/codeassembly.yaml) instead of the project's
  --json       Print the result as JSON instead of text
  --help, -h   Show this help message

Examples:
  codeassembly library list
  codeassembly library list --global --json
  codeassembly library show-collection recommended`,
  sizes: `Usage: codeassembly sizes [--global]

Rank the last recorded deployment's documents by size, with the context aggregates beneath them.

Options:
  --global     Read the home deployment's record instead of the project's
  --help, -h   Show this help message

Examples:
  codeassembly sizes
  codeassembly sizes --global`,
  status: `Usage: codeassembly status [--harness <name>]

Show the current state of installed items.

Options:
  --harness <name>  Harness to report: ${HARNESS_ARG_LIST} (default: all)
  --help, -h        Show this help message

Examples:
  codeassembly status
  codeassembly status --harness claude`,
  sync: `Usage: codeassembly sync [options]

Resolve this project's .agents/codeassembly.yaml and materialize the rulebooks, skills, subagents, and collections that
it declares. For a user of guidance: --dry-run answers "what does my declaration deploy on this machine?", naming the
source of each artifact, each shadowed artifact, and every failure that a real sync would hit, and writes nothing.

To check an authored content root instead, run codeassembly validate.

Options:
  --dry-run                 Report what the declaration resolves to, and write nothing
  --check                   Write nothing, and fail when a tracked-guidance file differs from what sync would write
  --global                  Resolve the user-global declaration (~/.agents/codeassembly.yaml) instead
  --harness <name>          Target harness: ${HARNESS_ARG_LIST} (default: all)
  --growth-ceiling-kib <n>  Warn when a document grows past n KiB (default: 5). Overrides CODEASSEMBLY_GROWTH_CEILING_KIB
  --override-writer         Write the home domain from an installation not designated by \`home-writer\` (--global only)
  --warn-only               Report a failure and exit 0 instead of failing (for lifecycle hooks)
  --help, -h                Show this help message

Examples:
  codeassembly sync --dry-run
  codeassembly sync --global`,
  uninstall: `Usage: codeassembly uninstall [--harness <name>] [--force]

Remove installed guidance, skills, and subagents. Keeps a file that was modified after installation unless --force is
given.

Options:
  --harness <name>  Harness to remove from: ${HARNESS_ARG_LIST} (default: all)
  --force           Remove modified files too
  --help, -h        Show this help message

Examples:
  codeassembly uninstall
  codeassembly uninstall --harness rovo --force`,
  validate: `Usage: codeassembly validate [--content <dir>] [--harness <name>]

Check an authored content root for defects that would affect a consumer, and write nothing. For a content author:
validate answers "is this content root well-formed?" It reads no declaration (.agents/codeassembly.yaml).

To check what this project's declaration deploys, run codeassembly sync --dry-run.

Options:
  --content <dir>   Content root to check; defaults to codeassembly.content in ./package.json
  --harness <name>  Harness to check against: ${HARNESS_ARG_LIST} (default: all)
  --help, -h        Show this help message

Examples:
  codeassembly validate
  codeassembly validate --content content --harness claude`,
};

/** Finds the help of `command`, or `undefined` when `command` does not name a command. */
export function findCommandHelp(command: string): string | undefined {
  return isCommandName(command) ? COMMAND_HELP[command] : undefined;
}

/** Reports whether `value` names a command. */
export function isCommandName(value: string): value is CommandName {
  return Object.hasOwn(COMMAND_HELP, value);
}
