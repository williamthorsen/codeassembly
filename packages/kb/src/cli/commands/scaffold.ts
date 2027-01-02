import { basename, dirname } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import type { KbDeclaredKeys } from '../../config/config-schema.ts';
import { isKbLoaderError } from '../../config/kb-loader-error.ts';
import { loadStoreSettings } from '../../config/load-store-settings.ts';
import { directoryExists } from '../../filesystem/exists.ts';
import { type KbGit, realGit } from '../../git/git.ts';
import { KB_DIR, resolveKbDir } from '../../layout/index.ts';
import { type KbLefthook, realLefthook } from '../../lefthook/lefthook.ts';
import { type RefreshOutcome, refreshSharedHooks } from '../../scaffold/refresh-shared-hooks.ts';
import { scaffold, type ScaffoldEntry } from '../../scaffold/scaffold.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import type { StoreRef } from '../format.ts';
import { takeInlineValue, takeValue } from '../parse-flag-value.ts';
import { resolveStore } from '../resolve-store.ts';
import type { CommandOutput } from './check.ts';

export const SCAFFOLD_HELP = `Usage: kb scaffold [options]

Write into an existing knowledge base any canonical file that it lacks, so that
a store created before a given file existed can acquire it. An existing file is
left untouched unless --force is given.

Writes, in a store of either layout:
  .agents/preferences.yaml
                         the store's name as project.slug, for the agent skills
  .claude/CLAUDE.md      an import of the repository-root AGENTS.md
  .editorconfig          editor and formatter settings (width, indent, line endings)
  .github/workflows/code-quality.yaml
                         CI stub that calls the shared knowledge-base checks
  .gitignore             untracked paths (Obsidian, OS, and local-only files)
  .kb/config.yaml        check configuration (commented; defaults apply)
  .kb/tag-aliases.yaml   tag-alias map (empty)
  .prettierrc.yaml       formatting configuration (commented), which leaves
                         the source records unformatted
  lefthook.yml           git-hook stub that loads the shared knowledge-base hooks
  README.md              the store's name as its title, and its declared scope

In a store in the legacy layout, also:
  content/, content/events/, content/sources/
  content/sources/.gitattributes
                         keeps git from converting a source record's line endings

In a store in the memex layout, whose root contains store.yaml, also:
  records/, records/observations/, records/sources/
  records/sources/.gitattributes
                         keeps git from converting a source record's line endings
  schemas/assertion.overlay.schema.json, schemas/observation.schema.json,
  schemas/source.overlay.schema.json
                         copies of the kb schemas that store.yaml names

The command does not write store.yaml, so it scaffolds a directory without one
in the legacy layout.

An unregistered store takes its repository's main worktree name as its name.

.kb/taxonomy.yaml is not part of this set: "kb taxonomy init" derives it from
the notes that the store already contains. Use "kb create" to make a new store.

lefthook.yml and code-quality.yaml run the checks that every store shares from
williamthorsen/codeassembly, so a version bump there reaches every store. To
adopt them, move any hook of the store's own into lefthook-local.yml and any CI
job into a workflow file of its own, run "kb scaffold --force", then run
"lefthook install" in each clone.

In a clone where lefthook's hooks are installed, the command then runs
"lefthook install" to refresh lefthook's copy of the shared hooks, so that a
newer pin takes effect at once; lefthook otherwise refetches them hourly. The
last line of the report says whether the refresh ran, and a refresh that
failed is reported on stderr.

The kb package's readyup kit reports a canonical file that is absent, or a
managed file that differs from its seed, and names this command as the fix.
See "Checking a store's repository setup" in the kb package's docs/store-maintenance.md.

Options:
  --force       Also replace each existing managed file with a fresh seed:
                .editorconfig, .prettierrc.yaml, lefthook.yml, code-quality.yaml,
                the sources folder's .gitattributes, and the schema copies. A
                seeded file, such as .gitignore or .kb/config.yaml, is the
                store's once written and is never replaced.
  --kb <name>   Use the named store from the kb.yaml registry. Without it, the
                nearest ancestor .kb/ directory is used.
  -h, --help    Show this help.

Exit codes:
  0  every canonical file is present, whether it was written or already there,
     and whether or not the shared hooks were refreshed
  2  usage error, unresolvable store, a store marked readonly in kb.yaml, a
     resolved path containing no ${KB_DIR}/, or a store whose min-writer-level
     is above this kb's writer level
`;

/**
 * Runs `kb scaffold`: parses options, resolves the store, writes the canonical files that it lacks, and refreshes
 * lefthook's copy of the shared hooks in a clone whose hooks are installed. A refresh that does not run is reported
 * without changing the exit code.
 *
 * A store that the registry marks `readonly` is refused. A resolved path without a `.kb/` is refused too: The
 * command back-fills a store rather than creating one, and a registry entry names a path without guaranteeing that a
 * store exists there.
 */
export async function runScaffold(input: {
  argv: readonly string[];
  cwd: string;
  git?: KbGit;
  home?: string;
  lefthook?: KbLefthook;
}): Promise<CommandOutput> {
  let options: ScaffoldOptions;
  try {
    options = parseScaffoldArgs(input.argv);
  } catch (error) {
    return { exitCode: 2, stdout: '', stderr: `kb scaffold: ${describeError(error)}\n${SCAFFOLD_HELP}` };
  }

  if (options.help) {
    return { exitCode: 0, stdout: SCAFFOLD_HELP, stderr: '' };
  }

  const resolved = await resolveStore({
    explicitKb: options.kb,
    cwd: input.cwd,
    ...(input.home !== undefined && { home: input.home }),
  });
  if (!resolved.ok) {
    return { exitCode: 2, stdout: '', stderr: `kb scaffold: ${resolved.message}\n` };
  }

  const store = resolved.store;
  const label = store.name ?? store.path;
  if (resolved.readonly) {
    return buildRefusal(`knowledge base "${label}" is marked readonly in kb.yaml; scaffold is refused`);
  }
  if (!(await directoryExists(resolveKbDir(store.path)))) {
    return buildRefusal(`no ${KB_DIR}/ directory at ${store.path}; run "kb create" to make a store there`);
  }

  const git = input.git ?? realGit;
  let entries: readonly ScaffoldEntry[];
  try {
    entries = await scaffold({
      storePath: store.path,
      name: store.name ?? resolveRepositoryName({ storePath: store.path, git }),
      force: options.force,
      declaration: await readDeclaredScope(store.path),
    });
  } catch (error) {
    if (isKbWriteGuardError(error)) return buildRefusal(error.message);
    throw error;
  }
  const refresh = refreshSharedHooks({ storePath: store.path, git, lefthook: input.lefthook ?? realLefthook });
  return {
    exitCode: 0,
    stdout: `${formatScaffolded(store, entries)}${formatRefreshLine(refresh)}`,
    stderr: refresh.status === 'failed' ? `kb scaffold: shared hooks not refreshed: ${refresh.reason}\n` : '',
  };
}

interface ScaffoldOptions {
  force: boolean;
  help: boolean;
  /** Explicit store name from `--kb`, or `null` for ancestor-walk discovery. */
  kb: string | null;
}

/**
 * Parses `kb scaffold` options. `--kb` accepts both the space (`--kb x`) and equals (`--kb=x`) forms. An unknown flag,
 * a positional argument, or a missing `--kb` value throws with a usage-style message.
 */
export function parseScaffoldArgs(argv: readonly string[]): ScaffoldOptions {
  let force = false;
  let help = false;
  let kb: string | null = null;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--force') {
      force = true;
      continue;
    }
    if (arg === '--kb') {
      kb = takeValue(argv, index, '--kb');
      index += 1;
      continue;
    }
    if (arg.startsWith('--kb=')) {
      kb = takeInlineValue(arg, '--kb=');
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`unknown flag: ${arg}`);
    }

    throw new Error(`unexpected argument: ${arg}`);
  }

  return { force, help, kb };
}

// region | Helpers

// Column width of the action label, sized to the longest of `created`, `present`, and `replaced`.
const ACTION_WIDTH = 8;

/** Builds a refusal `CommandOutput` (exit 2) from a message naming the ground for it. */
function buildRefusal(message: string): CommandOutput {
  return { exitCode: 2, stdout: '', stderr: `kb scaffold: ${message}\n` };
}

/**
 * Reads the `scope` that a store declares: in `store.yaml` in the memex layout, and in `.kb/config.yaml` otherwise. A
 * file that is absent or doesn't load declares none.
 */
async function readDeclaredScope(storePath: string): Promise<KbDeclaredKeys> {
  try {
    const { scope } = await loadStoreSettings(storePath);
    return scope === undefined ? {} : { scope };
  } catch (error) {
    if (isKbLoaderError(error)) return {};
    throw error;
  }
}

/**
 * Names an unregistered store after its repository's main worktree, so that a run from a linked worktree doesn't take
 * the worktree's directory name. Outside a non-bare repository, the store's own directory name serves.
 */
function resolveRepositoryName(input: { storePath: string; git: KbGit }): string {
  const commonDir = input.git.findCommonDir({ cwd: input.storePath });
  if (commonDir.ok && basename(commonDir.value) === '.git') {
    return basename(dirname(commonDir.value));
  }
  return basename(input.storePath);
}

/** Builds the stdout line that reports a refresh, which a failure reports on stderr in its place. */
function formatRefreshLine(outcome: RefreshOutcome): string {
  if (outcome.status === 'refreshed') return 'Shared hooks: refreshed\n';
  if (outcome.status === 'skipped') return `Shared hooks: not refreshed, ${outcome.reason}\n`;
  return '';
}

/** Builds a human summary naming the store and what the scaffold did about each canonical path. */
function formatScaffolded(store: StoreRef, entries: readonly ScaffoldEntry[]): string {
  const named = store.name === null ? '' : ` "${store.name}"`;
  const lines = [`Scaffolded knowledge base${named} at ${store.path}`];
  for (const entry of entries) {
    lines.push(`  ${entry.action.padEnd(ACTION_WIDTH)} ${entry.path}`);
  }
  return `${lines.join('\n')}\n`;
}

// endregion | Helpers
