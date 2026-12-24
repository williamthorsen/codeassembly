/* eslint n/no-process-exit: off */
/* eslint unicorn/no-process-exit: off */
import process from 'node:process';

import { describeError } from '@williamthorsen/toolbelt.errors';
import { resolveSelfVersion } from '@williamthorsen/toolbelt.packaging';
import {
  describeInvalidOutputStyle,
  type OutputStyleResolution,
  resolveOutputStyle,
} from '@williamthorsen/toolbelt.terminal/candidate';

import { findCommandHelp, isCommandName } from './command-help.ts';
import { bundleHelpersCommand } from './commands/bundle-helpers.ts';
import { generateLabelMap } from './commands/generate-label-map.ts';
import { initCommand, initGlobalCommand } from './commands/init.ts';
import { installCommand } from './commands/install.ts';
import { libraryListCommand } from './commands/library-list.ts';
import { libraryShowCollectionCommand } from './commands/library-show-collection.ts';
import { sizesCommand } from './commands/sizes.ts';
import { statusCommand } from './commands/status.ts';
import { renderDryRunReport, renderSyncReport } from './commands/sync/report.ts';
import { renderTrackedCheckReport } from './commands/sync/report-tracked.ts';
import { syncCommand, syncGlobalCommand } from './commands/sync/sync.ts';
import { isSyncValidationError } from './commands/sync/sync-validation-error.ts';
import { uninstallCommand } from './commands/uninstall.ts';
import { validateCommand } from './commands/validate.ts';
import { resolveGrowthCeiling } from './deployed-sizes/resolve-growth-ceiling.ts';
import { formatContentDefects } from './lib/content-defects.ts';
import { configureOutputStyle, emitReport, printLine } from './lib/emit-report.ts';
import type { InstallOptions } from './lib/types.ts';
import { isUsageError, USAGE_ERROR_EXIT_CODE } from './lib/usage-error.ts';
import { isHelpRequested, parseArgs } from './parse-args.ts';

const OUTPUT_STYLE_ENV_VAR = 'CODEASSEMBLY_OUTPUT_STYLE';

const SYNC_FAILURE_EFFECT = 'Nothing was written; the previously deployed guidance remains in effect.';

/**
 * Main CLI entry point.
 */
async function main(): Promise<void> {
  configureStreamStyles();
  const {
    command,
    subcommand,
    operand,
    options,
    check,
    content,
    help,
    version,
    global,
    growthCeilingKib,
    json,
    warnOnly,
  } = parseArgs(process.argv);

  if (version && !help) {
    console.info(resolveSelfVersion(import.meta.url));
    process.exit(0);
  }

  if (help || !command) {
    printHelpAndExit(command, help);
  }

  if (!isCommandName(command)) {
    console.error(`Error: Unknown command "${command}"`);
    printUsage(console.error);
    process.exit(USAGE_ERROR_EXIT_CODE);
  }

  rejectMisappliedCheck(command, check);

  try {
    switch (command) {
      case 'install':
        await installCommand(options);
        break;
      case 'init':
        await (global ? initGlobalCommand(options) : initCommand(options));
        break;
      case 'sync':
        await runSync({ options, check, global, growthCeilingKib, warnOnly });
        break;
      case 'uninstall':
        await uninstallCommand({ harness: options.harness, force: options.force });
        break;
      case 'sizes':
        await sizesCommand({ global });
        break;
      case 'status':
        await statusCommand({ harness: options.harness });
        break;
      // Exit here because a defect report is a multi-line list of findings, which the `catch` below would prefix
      // with `Error:` as though it were one failure.
      case 'validate':
        if (!(await validateCommand({ content, harness: options.harness }))) {
          process.exit(1);
        }
        break;
      // Exit here for the same reason as `validate`: A drift report lists one finding per bundle.
      case 'bundle-helpers':
        if (!(await bundleHelpersCommand({ check, content }))) {
          process.exit(1);
        }
        break;
      case 'library':
        await runLibrary(subcommand, operand, { global, json });
        break;
      case 'generate':
        await runGenerate(subcommand, options);
        break;
      default: {
        // Fail the typecheck when a command in `COMMAND_NAMES` does not have a case here.
        const unhandled: never = command;
        throw new Error(`Unhandled command "${String(unhandled)}"`);
      }
    }
  } catch (error) {
    console.error(`Error: ${describeError(error)}`);
    process.exit(exitCodeOf(error));
  }
}

// region | Helpers

/**
 * Resolves each stream's glyph style from `--output-style`, then `CODEASSEMBLY_OUTPUT_STYLE`, then the stream's own
 * terminal state, and exits with a usage error when either source names an invalid style, unless help is requested.
 */
function configureStreamStyles(): void {
  const stdout = resolveStreamStyle(process.stdout.isTTY);
  const stderr = resolveStreamStyle(process.stderr.isTTY);
  configureOutputStyle({ stderr: stderr.style, stdout: stdout.style });
  if (stdout.invalid === undefined || isHelpRequested(process.argv.slice(2))) {
    return;
  }

  console.error(`Error: ${describeInvalidOutputStyle(stdout.invalid)}`);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/** Maps a failure to its exit code: 2 for a usage error, and 1 for any other failure while running. */
function exitCodeOf(error: unknown): number {
  return isUsageError(error) ? USAGE_ERROR_EXIT_CODE : 1;
}

/**
 * Prints the help of `command` when it has its own, and the global usage otherwise, then exits: 0 with the help on
 * stdout when help was requested, and 2 with the usage on stderr when the command is missing.
 */
function printHelpAndExit(command: string, help: boolean): never {
  const commandHelp = help ? findCommandHelp(command) : undefined;
  if (commandHelp !== undefined) {
    console.info(commandHelp);
    process.exit(0);
  }
  if (help) {
    printUsage(console.info);
    process.exit(0);
  }
  printUsage(console.error);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/** Prints the global usage through `print`: stdout when help was requested, stderr after a usage error. */
function printUsage(print: (text: string) => void): void {
  print(`Usage: codeassembly <command> [options]

Commands:
  install          Install harness guidance files and scripts into the home harness directories from the declared sources
  init             Scaffold .agents/codeassembly.yaml (or --global for ~/.agents/codeassembly.yaml)
  sync             Resolve .agents/codeassembly.yaml and materialize declared rulebooks, skills, and subagents
  uninstall        Remove installed guidance, skills, and subagents
  sizes            Rank the last recorded deployment's documents by size, with the context aggregates beneath them
  status           Show the current state of installed items
  validate         For content authors: check a content root for defects that would affect a consumer; writes nothing.
                   To check this project's declaration, run sync --dry-run
  bundle-helpers   Bundle the helpers declared by a content root's manifest (needs the optional esbuild peer)
  library list     List each declared source's artifacts (rulebooks, skills, subagents, collections)
  library show-collection <slug>
                   Show a collection's members and everything that declaring it deploys
  generate <target> Generate a configuration file (e.g., label-map)

Options:
  --output-style <auto|plain|rich>  Print status glyphs as emoji (rich) or words (plain); auto (default) prints plain off a terminal, in CI, or under TERM=linux. Overrides CODEASSEMBLY_OUTPUT_STYLE
  --help, -h                        Show this help message; after a command, that command's own help
  --version, -V                     Print the version

Run codeassembly <command> --help for that command's options.`);
}

/** Exits with a usage error when `--check` accompanies a command that does not read it. */
function rejectMisappliedCheck(command: string, check: boolean): void {
  if (!(check && command !== 'bundle-helpers' && command !== 'sync')) {
    return;
  }

  console.error('Error: --check applies to `sync` and `bundle-helpers` only.');
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/**
 * Reports a failed sync and what the failure leaves in effect. A defect list is rendered as its own block: It is a
 * list of findings rather than one failure, and the `Error:` prefix would present it as the latter.
 */
function reportSyncFailure(error: unknown): void {
  if (isSyncValidationError(error)) {
    emitReport([
      { level: 'error', text: '' },
      { glyph: 'failed', level: 'error', text: `sync found ${error.defects.length} defect(s):` },
      { level: 'error', text: '' },
    ]);
    console.error(formatContentDefects(error.defects));
  } else {
    console.error(`Error: ${describeError(error)}`);
  }
  console.error(`\n${SYNC_FAILURE_EFFECT}`);
}

/** Resolves the glyph style of a stream whose terminal state is `isTty`, from the invocation and the environment. */
function resolveStreamStyle(isTty: boolean): OutputStyleResolution {
  return resolveOutputStyle({
    argv: process.argv.slice(2),
    env: process.env,
    envVar: OUTPUT_STYLE_ENV_VAR,
    flag: '--output-style',
    isTty,
  });
}

/**
 * Dispatches a `generate` target, printing that command's help to stderr and exiting with a usage error when the
 * target is missing or unknown.
 */
async function runGenerate(subcommand: string, options: InstallOptions): Promise<void> {
  if (subcommand !== 'label-map') {
    if (subcommand) console.error(`Error: Unknown generate target "${subcommand}"`);
    console.error(findCommandHelp('generate'));
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
  await generateLabelMap({ force: options.force });
}

/**
 * Dispatches a `library` subcommand, printing that command's help to stderr and exiting with a usage error when it is
 * missing or unknown, or when `show-collection` is not given a slug.
 */
async function runLibrary(
  subcommand: string,
  operand: string,
  options: { global: boolean; json: boolean },
): Promise<void> {
  if (subcommand === 'list') {
    await libraryListCommand(options);
    return;
  }
  if (subcommand === 'show-collection' && operand) {
    await libraryShowCollectionCommand(operand, options);
    return;
  }
  if (subcommand === 'show-collection') {
    console.error('Error: library show-collection needs the slug of a collection');
  } else if (subcommand) {
    console.error(`Error: Unknown library subcommand "${subcommand}"`);
  }
  console.error(findCommandHelp('library'));
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/**
 * Dispatches sync to the requested domain. Under `warnOnly`, a failure is reported and the process still exits 0 --
 * the behavior that a package-manager lifecycle hook needs, because aborting the install is far more disruptive than
 * stale guidance. The default exits 1, or 2 for a usage error, so an explicitly invoked sync still fails closed on
 * every guard raised by the command.
 */
async function runSync(input: {
  options: InstallOptions;
  check: boolean;
  global: boolean;
  growthCeilingKib: string | undefined;
  warnOnly: boolean;
}): Promise<void> {
  const { options, check, global, growthCeilingKib, warnOnly } = input;
  if (check) {
    await runSyncCheck(options, global);
    return;
  }
  try {
    const growthCeilingBytes = resolveGrowthCeiling({ option: growthCeilingKib, env: process.env });
    const syncOptions = { ...options, growthCeilingBytes };
    const outcome = await (global ? syncGlobalCommand(syncOptions) : syncCommand(syncOptions));
    emitReport(options.dryRun ? renderDryRunReport(outcome) : renderSyncReport(outcome));
  } catch (error: unknown) {
    if (warnOnly) {
      printLine({
        glyph: 'warning',
        level: 'warn',
        text: `sync failed: ${describeError(error)}\n${SYNC_FAILURE_EFFECT}`,
      });
      return;
    }
    reportSyncFailure(error);
    process.exit(exitCodeOf(error));
  }
}

/**
 * Runs `sync --check`: resolves the repository as a dry run, which runs every pre-write gate, and exits 1 when a gate
 * fails or a tracked file differs from what a sync would write, and 2 for a usage error. Writes nothing.
 */
async function runSyncCheck(options: InstallOptions, global: boolean): Promise<void> {
  if (global) {
    console.error('Error: --check compares the tracked files of a repository, so it does not apply with --global.');
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
  try {
    const report = renderTrackedCheckReport(await syncCommand({ ...options, dryRun: true }));
    emitReport(report.lines);
    if (report.isStale) {
      process.exit(1);
    }
  } catch (error: unknown) {
    reportSyncFailure(error);
    process.exit(exitCodeOf(error));
  }
}

// endregion | Helpers

await main();
