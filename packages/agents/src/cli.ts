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

import { findCommandHelp } from './command-help.ts';
import { bundleHelpersCommand } from './commands/bundle-helpers.ts';
import { generateLabelMap } from './commands/generate-label-map.ts';
import { initCommand, initGlobalCommand } from './commands/init.ts';
import { installCommand } from './commands/install.ts';
import { libraryListCommand } from './commands/library-list.ts';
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
import { HARNESS_ARG_LIST, parseArgs } from './parse-args.ts';

const OUTPUT_STYLE_ENV_VAR = 'CODEASSEMBLY_OUTPUT_STYLE';

const SYNC_FAILURE_EFFECT = 'Nothing was written; the previously deployed guidance remains in effect.';

/**
 * Main CLI entry point.
 */
async function main(): Promise<void> {
  configureStreamStyles();
  const { command, subcommand, options, check, content, help, version, global, growthCeilingKib, json, warnOnly } =
    parseArgs(process.argv);

  if (version && !help) {
    console.info(resolveSelfVersion(import.meta.url));
    process.exit(0);
  }

  if (help || !command) {
    printHelpAndExit(command, help);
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
        await runLibrary(subcommand, { global, json });
        break;
      case 'generate':
        await runGenerate(subcommand, options);
        break;
      default:
        console.error(`Error: Unknown command "${command}"`);
        printUsage();
        process.exit(1);
    }
  } catch (error) {
    console.error(`Error: ${describeError(error)}`);
    process.exit(1);
  }
}

// region | Helpers

/**
 * Resolves each stream's glyph style from `--output-style`, then `CODEASSEMBLY_OUTPUT_STYLE`, then the stream's own
 * terminal state, and exits with a usage error when either source names an invalid style.
 */
function configureStreamStyles(): void {
  const stdout = resolveStreamStyle(process.stdout.isTTY);
  const stderr = resolveStreamStyle(process.stderr.isTTY);
  configureOutputStyle({ stderr: stderr.style, stdout: stdout.style });
  if (stdout.invalid === undefined) {
    return;
  }

  console.error(`Error: ${describeInvalidOutputStyle(stdout.invalid)}`);
  process.exit(1);
}

/**
 * Prints the help of `command` when it has its own, and the global usage otherwise, then exits: 0 when help was
 * requested, 1 when the command is missing.
 */
function printHelpAndExit(command: string, help: boolean): never {
  const commandHelp = help ? findCommandHelp(command) : undefined;
  if (commandHelp !== undefined) {
    console.info(commandHelp);
    process.exit(0);
  }
  printUsage();
  process.exit(help ? 0 : 1);
}

/**
 * Prints usage information to stdout.
 */
function printUsage(): void {
  console.info(`Usage: codeassembly <command> [options]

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
  generate <target> Generate a configuration file (e.g., label-map)

Options:
  --content <dir>   Content root to act on; defaults to codeassembly.content in ./package.json (validate and bundle-helpers)
  --check           Writes nothing and fails on drift: under sync, a tracked-guidance file that differs from what sync would write; under bundle-helpers, a bundle that differs from a fresh build, is not recorded at HEAD, or does not have a helper
  --harness <name>  Target harness: ${HARNESS_ARG_LIST} (default: all)
  --link             Use symlinks instead of copies (install only)
  --force            Overwrite or remove modified files (install/uninstall)
  --dry-run          Show what would be done without making changes (install, sync, init)
  --growth-ceiling-kib <n>  Warn when a document grows past n KiB (default: 5) (sync only). Overrides CODEASSEMBLY_GROWTH_CEILING_KIB
  --global           Target the user-global tier (~/.agents/codeassembly.yaml) in the home; applies to sync, init, and library list, and reads the home deployment's record under sizes
  --json             Print the listing as JSON, with each source's content directory (library list only)
  --output-style <auto|plain|rich>  Print status glyphs as emoji (rich) or words (plain); auto (default) prints plain off a terminal, in CI, or under TERM=linux. Overrides CODEASSEMBLY_OUTPUT_STYLE
  --override-writer  Write the home domain from an installation not designated by \`home-writer\` (install and sync --global only)
  --warn-only        Report a failure and exit 0 instead of failing (sync only; for lifecycle hooks)
  --help, -h         Show this help message; after validate or sync, that command's own help
  --version, -V      Print the version`);
}

/** Exits with a usage error when `--check` accompanies a command that does not read it. */
function rejectMisappliedCheck(command: string, check: boolean): void {
  if (!(check && command !== 'bundle-helpers' && command !== 'sync')) {
    return;
  }

  console.error('Error: --check applies to `sync` and `bundle-helpers` only.');
  process.exit(1);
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

/** Dispatches a `generate` target, printing that command's usage and exiting non-zero when the target is unknown. */
async function runGenerate(subcommand: string, options: InstallOptions): Promise<void> {
  if (subcommand !== 'label-map') {
    if (subcommand) console.error(`Error: Unknown generate target "${subcommand}"`);
    console.info(findCommandHelp('generate'));
    process.exit(1);
  }
  await generateLabelMap({ force: options.force });
}

/** Dispatches a `library` subcommand, printing that command's usage and exiting non-zero when it is unknown. */
async function runLibrary(subcommand: string, options: { global: boolean; json: boolean }): Promise<void> {
  if (subcommand !== 'list') {
    if (subcommand) console.error(`Error: Unknown library subcommand "${subcommand}"`);
    console.info(findCommandHelp('library'));
    process.exit(1);
  }
  await libraryListCommand(options);
}

/**
 * Dispatches sync to the requested domain. Under `warnOnly`, a failure is reported and the process still exits 0 --
 * the behavior that a package-manager lifecycle hook needs, because aborting the install is far more disruptive than
 * stale guidance. The default exits 1, so an explicitly invoked sync still fails closed on every guard raised by the
 * command.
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
    process.exit(1);
  }
}

/**
 * Runs `sync --check`: resolves the repository as a dry run, which runs every pre-write gate, and exits 1 when a gate
 * fails or a tracked file differs from what a sync would write. Writes nothing.
 */
async function runSyncCheck(options: InstallOptions, global: boolean): Promise<void> {
  if (global) {
    console.error('Error: --check compares the tracked files of a repository, so it does not apply with --global.');
    process.exit(1);
  }
  try {
    const report = renderTrackedCheckReport(await syncCommand({ ...options, dryRun: true }));
    emitReport(report.lines);
    if (report.isStale) {
      process.exit(1);
    }
  } catch (error: unknown) {
    reportSyncFailure(error);
    process.exit(1);
  }
}

// endregion | Helpers

await main();
