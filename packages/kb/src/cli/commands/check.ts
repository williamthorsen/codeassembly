import { describeError } from '@williamthorsen/toolbelt.errors';
import type { OutputStyle } from '@williamthorsen/toolbelt.terminal/candidate';

import { check, type CheckResult } from '../../check/check.ts';
import type { HistoryBase } from '../../check/check-memex.ts';
import type { EnumeratedNote } from '../../check/enumerate.ts';
import { isKbLoaderError } from '../../config/kb-loader-error.ts';
import { type KbGit, realGit } from '../../git/git.ts';
import { RECORDS_DIR } from '../../layout/store-layout.ts';
import type { Finding } from '../../types.ts';
import { type CheckScope, formatHuman, formatJson, type StoreRef, summarize } from '../format.ts';
import { takeInlineValue, takeValue } from '../parse-flag-value.ts';
import { resolveStore } from '../resolve-store.ts';
import { resolveChangedPaths } from '../targeting/resolve-changed-paths.ts';
import { selectNotes } from '../targeting/select-notes.ts';

export interface CommandOutput {
  /** Process exit code: 0 clean, 1 error-severity findings, 2 usage/config error. */
  exitCode: 0 | 1 | 2;
  stdout: string;
  stderr: string;
}

export const CHECK_HELP = `Usage: kb check [paths...] [options]

Validate notes in a knowledge base against its tag aliases and cross-note
link and path rules. Without path arguments, every note is checked.
Cross-note rules always resolve against the whole store; a [[store:Target]]
link resolves against the store named by its prefix in the kb.yaml registry.

A store in the memex layout, whose root contains store.yaml, is validated
through memex, and its records under records/ are the notes. kb's lints and
store checks run alongside; a reference into another store does not resolve.

In the memex layout, each observation and source is also compared with the
record of the same id at the base: an observation's provenance fields (id,
record-type, created-at, session, cwd, repo, harness) and a source's whole
record must not change. A record new or deleted since the base, and a base
without store.yaml, are not reported. When the base does not resolve, the
check warns that the comparison did not run.

Targeting (mutually exclusive):
  [paths...]    Check only the notes matching the given glob patterns, files,
                or directories. Quote globs so that kb expands them itself. A
                directory checks every note beneath it. A path that does not
                match any note is a usage error unless it names a real
                non-note.
  --vs <ref>    Check only the notes changed between the working tree and the
                merge-base of <ref> and HEAD: follows renames, includes
                uncommitted edits, excludes deletions.

Options:
  --base <ref>  Compare with the merge-base of <ref> and HEAD. Without it,
                the base is the merge-base of the upstream and HEAD.
  --kb <name>   Check the named store from the kb.yaml registry. Without it,
                the nearest ancestor .kb/ directory is used.
  --json        Emit a JSON report instead of human-readable output.
  -h, --help    Show this help.

Exit codes:
  0  no error-severity findings in the checked notes (warnings allowed)
  1  one or more error-severity findings in the checked notes
  2  usage error, unresolvable store or --vs or --base ref, a path matching
     no note, or malformed config, aliases, taxonomy, or store.yaml
`;

/**
 * Runs `kb check`: parses options, resolves the store, runs the shared `check`, and formats the report.
 *
 * The command writes nothing to the store, so it ignores the registry's `readonly` flag. `check` throws a
 * `KbLoaderError` for a structural defect in a store file that it loads, and the command maps it to exit 2; any other
 * error from `check` propagates to the caller as a real crash. `style` sets the human report's glyphs, and
 * defaults to plain. `git` performs the run's repository queries, and defaults to running git.
 */
export async function runCheck(input: {
  argv: readonly string[];
  cwd: string;
  git?: KbGit;
  home?: string;
  style?: OutputStyle;
}): Promise<CommandOutput> {
  const git = input.git ?? realGit;
  let options: CheckOptions;
  try {
    options = parseCheckArgs(input.argv);
  } catch (error) {
    return buildUsageError(error);
  }

  if (options.help) {
    return { exitCode: 0, stdout: CHECK_HELP, stderr: '' };
  }

  const resolved = await resolveStore({
    explicitKb: options.kb,
    cwd: input.cwd,
    ...(input.home !== undefined && { home: input.home }),
  });
  if (!resolved.ok) {
    return { exitCode: 2, stdout: '', stderr: `kb check: ${resolved.message}\n` };
  }
  const store = resolved.store;

  const history = resolveHistoryBase({ storeRoot: store.path, ref: options.base, git });
  if ('error' in history) {
    return { exitCode: 2, stdout: '', stderr: `kb check: ${history.error}\n` };
  }

  let result;
  try {
    result = await check({
      kbRoot: store.path,
      cwd: input.cwd,
      git,
      history,
      ...(input.home !== undefined && { home: input.home }),
    });
  } catch (error) {
    if (isKbLoaderError(error)) {
      return { exitCode: 2, stdout: '', stderr: `kb check: ${error.message}\n` };
    }
    throw error;
  }

  const selection = await resolveSelection({ options, store, result, git });
  if (!selection.ok) {
    return { exitCode: 2, stdout: '', stderr: `kb check: ${selection.message}\n` };
  }

  const summary = summarize(selection.findings, selection.notes.length);
  // The whole-vault zero-match line names the store's targets, read from the config that `check` already resolved.
  const stdout = options.json
    ? formatJson({ store, summary, findings: selection.findings })
    : formatHuman({
        summary,
        findings: selection.findings,
        targets: result.layout === 'memex' ? [`${RECORDS_DIR}/`] : result.config.targets,
        scope: selection.scope,
        style: input.style ?? 'plain',
      });

  return { exitCode: summary.errors > 0 ? 1 : 0, stdout, stderr: '' };
}

interface CheckOptions {
  /** The `--base` ref to compare with, or `null` for the branch's upstream. */
  base: string | null;
  /** Explicit store name from `--kb`, or `null` for ancestor-walk discovery. */
  kb: string | null;
  json: boolean;
  help: boolean;
  /** Positional glob/path/directory arguments selecting which notes to check; empty for a whole-vault run. */
  patterns: string[];
  /** The `--vs` ref to diff against, or `null` when not supplied. */
  vs: string | null;
}

/**
 * Parses `kb check` options. `--base`, `--kb`, and `--vs` each accept both the space (`--kb x`) and equals (`--kb=x`)
 * forms; non-flag arguments are collected as selection patterns. Unknown flags, a missing flag value, or combining
 * patterns with `--vs` throw with a usage-style message.
 */
export function parseCheckArgs(argv: readonly string[]): CheckOptions {
  let base: string | null = null;
  let kb: string | null = null;
  let json = false;
  let help = false;
  let vs: string | null = null;
  const patterns: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--json') {
      json = true;
      continue;
    }
    if (arg === '--base') {
      base = takeValue(argv, index, '--base');
      index += 1;
      continue;
    }
    if (arg.startsWith('--base=')) {
      base = takeInlineValue(arg, '--base=');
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
    if (arg === '--vs') {
      vs = takeValue(argv, index, '--vs');
      index += 1;
      continue;
    }
    if (arg.startsWith('--vs=')) {
      vs = takeInlineValue(arg, '--vs=');
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`unknown flag: ${arg}`);
    }

    patterns.push(arg);
  }

  if (vs !== null && patterns.length > 0) {
    throw new Error('--vs cannot be combined with path arguments');
  }

  return { base, kb, json, help, patterns, vs };
}

// region | Helpers

/** Builds a usage-error `CommandOutput` (exit 2) from a thrown parse error. */
function buildUsageError(error: unknown): CommandOutput {
  return { exitCode: 2, stdout: '', stderr: `kb check: ${describeError(error)}\n${CHECK_HELP}` };
}

/**
 * Resolves the base with which the check compares the store: the merge-base of `ref`, or of `@{upstream}` when `ref`
 * is `null`, with HEAD. An explicit ref that does not resolve is an error; an upstream that does not resolve becomes
 * the reason that the check reports.
 */
function resolveHistoryBase(input: {
  storeRoot: string;
  ref: string | null;
  git: KbGit;
}): HistoryBase | { error: string } {
  const ref = input.ref ?? UPSTREAM_REF;
  const mergeBase = input.git.findMergeBase({ cwd: input.storeRoot, ref });
  if (mergeBase.ok) return { commit: mergeBase.value };
  if (input.ref !== null) return { error: `could not resolve ref "${ref}": ${mergeBase.message}` };
  return { unavailable: `could not resolve ${UPSTREAM_REF}: ${mergeBase.message}` };
}

/** The selected notes and findings for the run, or a usage-error message (exit 2). */
type SelectionOutcome =
  | { ok: true; scope: CheckScope; notes: readonly EnumeratedNote[]; findings: readonly Finding[] }
  | { ok: false; message: string };

/**
 * Narrows a whole-vault `CheckResult` to the notes targeted by the run. A bare run passes through unchanged; `--vs`
 * resolves changed paths via git (a bad ref fails with exit 2), and pattern selection drops non-notes while reporting
 * a path that matches nothing real as a usage error. Note-scoped findings are filtered to the selected notes by their
 * absolute path, so cross-references stay resolved against the whole vault while the report and exit code cover only
 * the selection. Because vault-scoped findings describe the store rather than any one note, the filter keeps them,
 * and they appear under every selection.
 */
async function resolveSelection(input: {
  options: CheckOptions;
  store: StoreRef;
  result: CheckResult;
  git: KbGit;
}): Promise<SelectionOutcome> {
  const { options, store, result, git } = input;

  if (options.vs === null && options.patterns.length === 0) {
    return { ok: true, scope: 'vault', notes: result.notes, findings: result.findings };
  }

  let scope: CheckScope = 'patterns';
  let patterns = options.patterns;
  if (options.vs !== null) {
    scope = 'vs';
    const changed = resolveChangedPaths({ storeRoot: store.path, ref: options.vs, git });
    if (!changed.ok) {
      return { ok: false, message: changed.message };
    }
    patterns = changed.paths;
  }

  const selection = await selectNotes({ notes: result.notes, patterns, storeRoot: store.path });
  if (selection.unmatched.length > 0) {
    return { ok: false, message: `these paths did not match any note: ${selection.unmatched.join(', ')}` };
  }

  const selectedPaths = new Set(selection.selected.map((entry) => entry.path));
  const findings = result.findings.filter((finding) => finding.scope === 'vault' || selectedPaths.has(finding.path));
  return { ok: true, scope, notes: selection.selected, findings };
}

/** The ref of the branch's upstream, which is the base when `--base` is absent. */
const UPSTREAM_REF = '@{upstream}';

// endregion | Helpers
