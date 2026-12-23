import { HARNESS_ARG_LIST } from './parse-args.ts';

/** Each command's own help, keyed by command name. A command without an entry prints the global usage. */
const COMMAND_HELP: Readonly<Record<string, string>> = {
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

/** Finds the help of `command`, or `undefined` when the command does not have help of its own. */
export function findCommandHelp(command: string): string | undefined {
  return Object.hasOwn(COMMAND_HELP, command) ? COMMAND_HELP[command] : undefined;
}
