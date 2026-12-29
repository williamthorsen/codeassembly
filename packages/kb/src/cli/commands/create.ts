import { homedir } from 'node:os';
import { join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { type KbDeclaration, REPO_PATTERN } from '../../config/config-schema.ts';
import { create, type CreatedStore } from '../../create/create.ts';
import { takeInlineValue, takeValue } from '../parse-flag-value.ts';
import type { SelectKbPrompt } from '../select-kb-prompt.ts';
import type { CommandOutput } from './check.ts';
import { runSetDefault } from './set-default.ts';

export const CREATE_HELP = `Usage: kb create --scope <text> --kind <project|domain> [--repo <owner/name>] [options]

Scaffold a new knowledge base in the current directory and register it in the user-global kb.yaml registry.

The store's .kb/config.yaml declares what the store is for: --scope and --kind are required, and --kind project
also requires --repo.

Registering leaves the registry's entries in alphabetical order, preserving its comments and formatting.

When the registry does not have a default knowledge base, the new store becomes the default.
If other knowledge bases are already registered, the command prompts for a choice (or "kb set-default" sets one later).

Creates:
  .agents/preferences.yaml
                         the store's name as project.slug, for the agent skills
  .claude/CLAUDE.md      an import of the repository-root AGENTS.md
  .editorconfig          editor and formatter settings (width, indent, line endings)
  .github/workflows/code-quality.yaml
                         CI stub that calls the shared knowledge-base checks
  .gitignore             untracked paths (Obsidian, OS, and local-only files)
  .kb/config.yaml        the declared scope, kind, and repo, with the commented check defaults
  .kb/tag-aliases.yaml   tag-alias map (empty)
  .prettierrc.yaml       formatting configuration (commented)
  content/, content/events/, content/sources/
  content/sources/.gitattributes
                         keeps git from converting a source record's line endings
  lefthook.yml           git-hook stub that loads the shared knowledge-base hooks
  README.md              the store's name as its title, and its declared scope

The kb package's readyup kit reports a canonical file that is absent, or a managed file that differs from its seed,
and names "kb scaffold" as the fix. See "Checking a store's repository setup" in the kb package's
docs/store-maintenance.md.

Options:
  --description <text>  Description for the registry entry; cannot be combined with --no-register.
  --kind <kind>         Required. project for a store that serves one repository, domain for a subject area.
  --name <name>         Registry name for the store. Defaults to the directory name.
  --no-register         Scaffold without writing the kb.yaml registry entry.
  --repo <owner/name>   The GitHub repository that a project store serves. Required with --kind project, and
                        rejected with --kind domain.
  --scope <text>        Required. One sentence stating what belongs in the store.
  -h, --help            Show this help.

Exit codes:
  0  store created
  2  usage error (including a missing or invalid declaration), an existing .kb/ in the directory, or an
     already-registered name
`;

/**
 * Runs `kb create`: parses options, scaffolds a store in `cwd`, and (unless `--no-register`) registers it in the
 * user-global `~/.agents/kb.yaml`. After registering, it ensures a default knowledge base: The new store becomes the
 * default when none is set and it is the only KB; when other KBs already exist without a default, it delegates to
 * `kb set-default`'s picker (or, without a `selectKb` on a non-interactive stdin, points the user there). A
 * precondition failure from `create` (an existing `.kb/` or an already-registered name) maps to exit 2; a genuine I/O
 * error propagates to the caller.
 */
export async function runCreate(input: {
  argv: readonly string[];
  cwd: string;
  home?: string;
  selectKb?: SelectKbPrompt;
}): Promise<CommandOutput> {
  let options: CreateOptions;
  try {
    options = parseCreateArgs(input.argv);
  } catch (error) {
    return buildUsageError(error);
  }

  if (options.help) {
    return { exitCode: 0, stdout: CREATE_HELP, stderr: '' };
  }

  const registryPath = join(input.home ?? homedir(), '.agents', 'kb.yaml');
  const base = {
    targetDir: input.cwd,
    declaration: options.declaration,
    ...(options.name !== null && { name: options.name }),
  };
  const outcome = options.noRegister
    ? await create({ ...base, register: false })
    : await create({
        ...base,
        register: true,
        registryPath,
        ...(options.description !== null && { description: options.description }),
      });

  if (!outcome.ok) {
    return { exitCode: 2, stdout: '', stderr: `kb create: ${outcome.message}\n` };
  }

  const summary = formatCreated(outcome.created, registryPath);
  if (outcome.created.defaultKb !== 'needs-selection') {
    return { exitCode: 0, stdout: summary, stderr: '' };
  }

  // The registry does not set a default and other KBs already exist: Let the user pick one, reusing `kb set-default`'s
  // interactive form.
  if (input.selectKb === undefined) {
    return { exitCode: 0, stdout: summary + UNSET_DEFAULT_HINT, stderr: '' };
  }
  const selection = await runSetDefault({
    argv: [],
    ...(input.home !== undefined && { home: input.home }),
    selectKb: input.selectKb,
  });
  // The exit code reflects the store creation that already succeeded, not the follow-on default selection.
  return { exitCode: 0, stdout: summary + selection.stdout, stderr: selection.stderr };
}

/** Parsed `kb create` options: a help request, or everything that creating a store needs. */
type CreateOptions =
  | { help: true }
  | {
      help: false;
      /** What the store is for, from `--scope`, `--kind`, and `--repo`. */
      declaration: KbDeclaration;
      /** Description from `--description`, or `null` to write the entry without one. */
      description: string | null;
      /** Explicit registry name from `--name`, or `null` to default to the directory name. */
      name: string | null;
      noRegister: boolean;
    };

/**
 * Parses `kb create` options. Each value-taking flag accepts both the space form and the equals form. Unknown flags, a
 * missing value, a description supplied alongside `--no-register`, or a missing or invalid declaration throw with a
 * usage-style message. `--help` returns before the declaration is required.
 */
export function parseCreateArgs(argv: readonly string[]): CreateOptions {
  let description: string | null = null;
  let kind: string | null = null;
  let name: string | null = null;
  let repo: string | null = null;
  let scope: string | null = null;
  let noRegister = false;
  let help = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--description') {
      description = takeValue(argv, index, '--description');
      index += 1;
      continue;
    }
    if (arg.startsWith('--description=')) {
      description = takeInlineValue(arg, '--description=');
      continue;
    }
    if (arg === '--kind') {
      kind = takeValue(argv, index, '--kind');
      index += 1;
      continue;
    }
    if (arg.startsWith('--kind=')) {
      kind = takeInlineValue(arg, '--kind=');
      continue;
    }
    if (arg === '--no-register') {
      noRegister = true;
      continue;
    }
    if (arg === '--name') {
      name = takeValue(argv, index, '--name');
      index += 1;
      continue;
    }
    if (arg.startsWith('--name=')) {
      name = takeInlineValue(arg, '--name=');
      continue;
    }
    if (arg === '--repo') {
      repo = takeValue(argv, index, '--repo');
      index += 1;
      continue;
    }
    if (arg.startsWith('--repo=')) {
      repo = takeInlineValue(arg, '--repo=');
      continue;
    }
    if (arg === '--scope') {
      scope = takeValue(argv, index, '--scope');
      index += 1;
      continue;
    }
    if (arg.startsWith('--scope=')) {
      scope = takeInlineValue(arg, '--scope=');
      continue;
    }

    throw new Error(`unknown flag: ${arg}`);
  }

  // Nothing stores a description without a registry entry, so reject the combination rather than discarding it.
  if (noRegister && description !== null) {
    throw new Error('--description cannot be combined with --no-register');
  }

  if (help) {
    return { help };
  }

  return { help, declaration: buildDeclaration({ kind, repo, scope }), description, name, noRegister };
}

// region | Helpers

const UNSET_DEFAULT_HINT =
  'Multiple knowledge bases are registered, but the registry does not set a default. Run `kb set-default` to choose one.\n';

/** Validates the declaration flags and builds the declaration, throwing a usage-style message on a defect. */
function buildDeclaration(input: { kind: string | null; repo: string | null; scope: string | null }): KbDeclaration {
  const scope = input.scope?.trim() ?? '';
  if (scope === '') {
    throw new Error('--scope is required: one sentence stating what belongs in the store');
  }
  if (input.kind === 'domain') {
    if (input.repo !== null) {
      throw new Error('--repo cannot be combined with --kind domain');
    }
    return { scope, kind: 'domain' };
  }
  if (input.kind === 'project') {
    if (input.repo === null) {
      throw new Error('--kind project requires --repo <owner/name>');
    }
    if (!REPO_PATTERN.test(input.repo)) {
      throw new Error(`--repo must be a GitHub repository in the form owner/name, not "${input.repo}"`);
    }
    return { scope, kind: 'project', repo: input.repo };
  }
  throw new Error(
    input.kind === null
      ? '--kind is required: project or domain'
      : `--kind must be project or domain, not "${input.kind}"`,
  );
}

/** Builds a usage-error `CommandOutput` (exit 2) from a thrown parse error. */
function buildUsageError(error: unknown): CommandOutput {
  return { exitCode: 2, stdout: '', stderr: `kb create: ${describeError(error)}\n${CREATE_HELP}` };
}

/** Builds a human summary of a created store. */
function formatCreated(created: CreatedStore, registryPath: string): string {
  const lines = [`Created knowledge base "${created.name}" at ${created.storePath}`];
  for (const path of created.created) {
    lines.push(`  ${path}`);
  }
  lines.push(created.registered ? `Registered in ${registryPath}` : 'Not registered (--no-register).');
  const { declaration } = created;
  lines.push(
    declaration.kind === 'project' ? `Kind: project (${declaration.repo})` : 'Kind: domain',
    `Scope: ${declaration.scope}`,
  );
  if (created.description !== undefined) {
    lines.push(`Description: ${created.description}`);
  }
  if (created.defaultKb === 'set') {
    lines.push('Set as the default knowledge base.');
  }
  return `${lines.join('\n')}\n`;
}

// endregion | Helpers
