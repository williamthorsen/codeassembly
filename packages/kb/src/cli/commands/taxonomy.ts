import { describeError } from '@williamthorsen/toolbelt.errors';

import { enumerateNotes } from '../../check/enumerate.ts';
import { isKbLoaderError } from '../../config/kb-loader-error.ts';
import { loadKbConfig } from '../../config/load-config.ts';
import { type KbGit, realGit } from '../../git/git.ts';
import { detectStoreLayout } from '../../layout/detect-store-layout.ts';
import { MEMEX_ASSERTIONS_DIR, resolveKbDir, TAXONOMY_FILE } from '../../layout/index.ts';
import { isKbWriteGuardError } from '../../store/kb-write-guard-error.ts';
import { openKbStore } from '../../store/open-kb-store.ts';
import { deriveDomains } from '../../taxonomy/domain-paths.ts';
import { loadTaxonomy } from '../../taxonomy/load-taxonomy.ts';
import { writeTaxonomy } from '../../taxonomy/write-taxonomy.ts';
import type { KbRoot } from '../../types.ts';
import { takeInlineValue, takeValue } from '../parse-flag-value.ts';
import { resolveStore } from '../resolve-store.ts';
import type { CommandOutput } from './check.ts';

export const TAXONOMY_HELP = `Usage: kb taxonomy init [options]

Derive a starting taxonomy from the notes that a knowledge base already
contains, so that a taxonomy can be introduced to a populated store without
"kb check" reporting every folder as undeclared. Every folder containing
notes is declared, along with each of its ancestors, under "provisional:"
without a description: The command cannot invent descriptions, and
provisional already means "declared, not yet reviewed".

Options:
  --kb <name>   Use the named store from the kb.yaml registry. Without it, the
                nearest ancestor .kb/ directory is used.
  --merge       Add only the domains that an existing taxonomy does not
                declare. Without it, a store that already has a taxonomy is
                left untouched.
  -h, --help    Show this help.

Exit codes:
  0  the taxonomy was written, or already declared every derived domain
  2  usage error, unresolvable store, a store marked readonly in kb.yaml,
     malformed config or taxonomy, an existing taxonomy without --merge, or a
     store whose min-writer-level is above this kb's writer level
`;

/**
 * Runs `kb taxonomy`: parses options, resolves the store, derives the domains implied by its notes, and declares them.
 *
 * In the legacy layout, the command derives the domains from the same enumeration that `kb check` reads, so a later
 * `kb check` does not report any taxonomy drift for a store that this command back-filled; in the memex layout, it
 * derives them from the folders of the store's assertions. A store that the registry marks `readonly` is refused. The
 * loaders throw a `KbLoaderError` for a malformed `.kb/config.yaml` or `.kb/taxonomy.yaml`, and the command maps that
 * error to exit 2; any other error propagates to the caller as a real crash.
 */
export async function runTaxonomy(input: {
  argv: readonly string[];
  cwd: string;
  git?: KbGit;
  home?: string;
}): Promise<CommandOutput> {
  let options: TaxonomyOptions;
  try {
    options = parseTaxonomyArgs(input.argv);
  } catch (error) {
    return { exitCode: 2, stdout: '', stderr: `kb taxonomy: ${describeError(error)}\n${TAXONOMY_HELP}` };
  }

  if (options.help) {
    return { exitCode: 0, stdout: TAXONOMY_HELP, stderr: '' };
  }
  if (options.subcommand === null) {
    return { exitCode: 2, stdout: '', stderr: `kb taxonomy: no subcommand given\n${TAXONOMY_HELP}` };
  }

  const resolved = await resolveStore({
    explicitKb: options.kb,
    cwd: input.cwd,
    ...(input.home !== undefined && { home: input.home }),
  });
  if (!resolved.ok) {
    return { exitCode: 2, stdout: '', stderr: `kb taxonomy: ${resolved.message}\n` };
  }
  if (resolved.readonly) {
    const name = resolved.store.name ?? resolved.store.path;
    const message = `knowledge base "${name}" is marked readonly in kb.yaml; taxonomy init is refused`;
    return { exitCode: 2, stdout: '', stderr: `kb taxonomy: ${message}\n` };
  }
  const kbRoot: KbRoot = { path: resolved.store.path, kbDir: resolveKbDir(resolved.store.path) };

  try {
    return await initTaxonomy({ kbRoot, merge: options.merge, git: input.git ?? realGit });
  } catch (error) {
    if (isKbLoaderError(error) || isKbWriteGuardError(error)) {
      return { exitCode: 2, stdout: '', stderr: `kb taxonomy: ${error.message}\n` };
    }
    throw error;
  }
}

interface TaxonomyOptions {
  subcommand: 'init' | null;
  /** Explicit store name from `--kb`, or `null` for ancestor-walk discovery. */
  kb: string | null;
  merge: boolean;
  help: boolean;
}

/**
 * Parses `kb taxonomy` options. `--kb` accepts both the space (`--kb x`) and equals (`--kb=x`) forms. An unknown flag,
 * an unknown subcommand, a missing `--kb` value, or a second subcommand throws with a usage-style message.
 */
export function parseTaxonomyArgs(argv: readonly string[]): TaxonomyOptions {
  let subcommand: 'init' | null = null;
  let kb: string | null = null;
  let merge = false;
  let help = false;

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--merge') {
      merge = true;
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
    if (arg !== 'init') {
      throw new Error(`unknown subcommand: ${arg}`);
    }
    if (subcommand !== null) {
      throw new Error('only one subcommand may be given');
    }
    subcommand = arg;
  }

  return { subcommand, kb, merge, help };
}

// region | Helpers

/**
 * Declares every domain implied by the store's notes. Refuses a store that already declares domains unless `merge` is
 * set, in which case only the absent ones are added.
 */
async function initTaxonomy(input: { kbRoot: KbRoot; merge: boolean; git: KbGit }): Promise<CommandOutput> {
  const { kbRoot, merge, git } = input;

  const existing = await loadTaxonomy({ kbRoot });
  if (existing.size > 0 && !merge) {
    const message = `${TAXONOMY_FILE} already declares ${existing.size} domains; pass --merge to add the missing ones`;
    return { exitCode: 2, stdout: '', stderr: `kb taxonomy: ${message}\n` };
  }

  const domains = await deriveStoreDomains({ kbRoot, git });

  if (domains.length === 0) {
    return {
      exitCode: 0,
      stdout: `the assertion folders do not contain any notes; ${TAXONOMY_FILE} not written\n`,
      stderr: '',
    };
  }

  const { added } = await writeTaxonomy({
    kbRoot,
    declarations: domains.map((path) => ({ path, provisional: true })),
  });

  if (added.length === 0) {
    return { exitCode: 0, stdout: `${TAXONOMY_FILE} already declares every derived domain\n`, stderr: '' };
  }
  return { exitCode: 0, stdout: `declared ${added.length} domains in ${TAXONOMY_FILE}\n`, stderr: '' };
}

/**
 * Derives the domains that a store's assertions imply. A memex store's assertions are read through the store reader,
 * which includes an assertion that does not map onto the domain model, since its folder still implies a domain.
 */
async function deriveStoreDomains(input: { kbRoot: KbRoot; git: KbGit }): Promise<string[]> {
  const { kbRoot, git } = input;
  if ((await detectStoreLayout(kbRoot.path)) === 'memex') {
    const { records, problems } = await (await openKbStore({ root: kbRoot.path })).listAssertions();
    return deriveDomains(
      [...records, ...problems].map((entry) => entry.path),
      MEMEX_ASSERTIONS_DIR,
    );
  }
  const config = await loadKbConfig({ kbRoot });
  const notes = await enumerateNotes({ kbRoot: kbRoot.path, config, git });
  return deriveDomains(notes.map((note) => note.relativePath));
}

// endregion | Helpers
