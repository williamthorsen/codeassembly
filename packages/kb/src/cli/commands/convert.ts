import { describeError } from '@williamthorsen/toolbelt.errors';
import { resolveSelfVersion } from '@williamthorsen/toolbelt.packaging';

import { applyConversion, type ApplyResult } from '../../convert/apply-conversion.ts';
import { findReleaseRefusal, lookupLatestRelease, type ReleaseLookup } from '../../convert/check-latest-release.ts';
import { type ConversionPlan, planConversion, planRegistryConversions } from '../../convert/plan-conversion.ts';
import type { ConversionRefusal, StoreConversion } from '../../convert/types.ts';
import { tryLoadKbRegistry } from '../../discovery/load-registry.ts';
import { type KbGit, type KbGitWriter, realGit, realGitWriter } from '../../git/git.ts';
import { takeInlineValue, takeValue } from '../parse-flag-value.ts';
import { resolveStore } from '../resolve-store.ts';
import type { CommandOutput } from './check.ts';

export const CONVERT_HELP = `Usage: kb convert [options]

Convert a knowledge base from the legacy layout to the memex layout, in two
commits in the store's repository: one that moves every file under content/ to
records/ with "git mv", so that "git log --follow" follows each file across it,
then one that rewrites the moved records and the store's own files, including
a new store.yaml. A store without any file to move gets the second alone. Both
commits skip the repository's git hooks, because the store's formatter would
otherwise rewrite the source records in the first one.

The store's id is its kb.yaml registry key, and its title is that entry's
description. Without writing anything, the command refuses a store that:
  - already has store.yaml
  - has uncommitted or untracked changes, or is not in a git working tree
  - has no kb.yaml registry entry, or an entry without a description or
    marked readonly
  - is on a branch without an upstream that can be fetched, whose upstream
    already has store.yaml, or whose HEAD differs from its upstream
  - contains a record or a link that the conversion cannot carry over
It also refuses every store when this kb is older than the newest release of
@williamthorsen/kb on the npm registry, or when the registry cannot be
reached; "npx --yes @williamthorsen/kb@latest convert" runs the newest.

Every run, --dry-run included, looks up the newest release and fetches the
branch's upstream, which updates its remote-tracking ref; a dry run writes
nothing to the store.

Convert each store once, on one clone, after every machine's pending records
are merged, which one clone cannot check. The conversion declares this kb's
writer level as min-writer-level in .kb/config.yaml, so that an older writer
refuses the store. See "Converting a store to the memex layout" in the kb
package's docs/store-maintenance.md.

Options:
  -n, --dry-run  Report the conversion and every refusal, and write nothing.
  --all          With --dry-run, report every store in the kb.yaml registry,
                 and each one that this machine does not have.
  --kb <name>    Convert the named store from the kb.yaml registry. Without it,
                 the nearest ancestor .kb/ directory is used.
  --json         Print the result as JSON.
  -v, --verbose  List each move, write, and deletion.
  -h, --help     Show this help.

Examples:
  kb convert --dry-run --all   # report what converting every store would do
  kb convert --kb notes        # convert the store registered as notes

Exit codes:
  0  the store converted, or the dry run found no refusal
  1  a store was refused, or the conversion stopped partway
  2  usage error, an unresolvable store, or a kb.yaml that does not load
`;

/**
 * Runs `kb convert`: parses options, plans the conversion of the resolved store, or of every registered store with
 * `--all`, and without `--dry-run` applies a conversion that nothing refuses.
 */
export async function runConvert(input: {
  argv: readonly string[];
  cwd: string;
  git?: KbGit;
  home?: string;
  lookupLatestRelease?: () => Promise<ReleaseLookup>;
  writer?: KbGitWriter;
}): Promise<CommandOutput> {
  let options: ConvertOptions;
  try {
    options = parseConvertArgs(input.argv);
  } catch (error) {
    return buildUsageError(`${describeError(error)}\n${CONVERT_HELP}`);
  }
  if (options.help) return { exitCode: 0, stdout: CONVERT_HELP, stderr: '' };
  if (options.all && !options.dryRun) {
    return buildUsageError('--all requires --dry-run, because a store converts on one clone at a time\n');
  }
  if (options.all && options.kb !== null) return buildUsageError('--all and --kb cannot be combined\n');

  const home = input.home === undefined ? {} : { home: input.home };
  const loaded = await tryLoadKbRegistry({ projectDir: input.cwd, ...home });
  if (loaded.error !== undefined) return buildUsageError(`kb.yaml could not be loaded: ${loaded.error}\n`);
  const registry = loaded.config;
  const git = { git: input.git ?? realGit, writer: input.writer ?? realGitWriter };

  let storePath: string | undefined;
  if (!options.all) {
    const resolved = await resolveStore({ explicitKb: options.kb, cwd: input.cwd, ...home });
    if (!resolved.ok) return buildUsageError(`${resolved.message}\n`);
    storePath = resolved.store.path;
  }
  const release = await checkRelease(input.lookupLatestRelease ?? lookupLatestRelease);
  const plans: ConversionPlan[] =
    storePath === undefined
      ? await planRegistryConversions({ registry, git, ...release })
      : [await planConversion({ storePath, registry, git, ...release })];

  const reports = plans.map(buildStoreReport);
  const [only] = plans;
  let stderr = '';
  if (!options.dryRun && only?.status === 'planned') {
    const applied = await applyPlannedConversion(only, git.writer);
    reports[0] = applied.report;
    stderr = applied.stderr;
  }

  const stdout = options.json ? `${JSON.stringify({ stores: reports }, null, 2)}\n` : formatText(reports, options);
  const blocked = reports.some((report) => report.status === 'refused' || report.status === 'failed');
  return { exitCode: blocked ? 1 : 0, stdout, stderr };
}

interface ConvertOptions {
  all: boolean;
  dryRun: boolean;
  help: boolean;
  json: boolean;
  /** Explicit store name from `--kb`, or `null` for ancestor-walk discovery. */
  kb: string | null;
  verbose: boolean;
}

/**
 * Parses `kb convert` options. `--kb` accepts both the space (`--kb x`) and equals (`--kb=x`) forms. An unknown flag,
 * a positional argument, or a missing `--kb` value throws with a usage-style message.
 */
export function parseConvertArgs(argv: readonly string[]): ConvertOptions {
  const options: ConvertOptions = { all: false, dryRun: false, help: false, json: false, kb: null, verbose: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === undefined) continue;
    const flag = FLAGS[arg];
    if (flag !== undefined) {
      options[flag] = true;
      continue;
    }
    if (arg === '--kb') {
      options.kb = takeValue(argv, index, '--kb');
      index += 1;
      continue;
    }
    if (arg.startsWith('--kb=')) {
      options.kb = takeInlineValue(arg, '--kb=');
      continue;
    }
    throw new Error(arg.startsWith('-') ? `unknown flag: ${arg}` : `unexpected argument: ${arg}`);
  }
  return options;
}

// region | Helpers

/** Applies a planned conversion and returns the store's report of it, with the failure to print on stderr, if any. */
async function applyPlannedConversion(
  plan: Extract<ConversionPlan, { status: 'planned' }>,
  writer: KbGitWriter,
): Promise<{ report: StoreReport; stderr: string }> {
  const applied = await applyConversion({ storePath: plan.path, conversion: plan.conversion, writer });
  if (applied.ok)
    return { report: { ...buildStoreReport(plan), status: 'converted', commits: applied.commits }, stderr: '' };
  const { step, message, moveCommit } = applied;
  const failure = { step, message, ...(moveCommit !== undefined && { moveCommit }) };
  return { report: { ...buildStoreReport(plan), status: 'failed', failure }, stderr: formatApplyFailure(applied) };
}

/** The boolean flags that `kb convert` accepts, by each spelling. */
const FLAGS: Readonly<Record<string, 'all' | 'dryRun' | 'help' | 'json' | 'verbose'>> = {
  '--all': 'all',
  '--dry-run': 'dryRun',
  '--help': 'help',
  '--json': 'json',
  '--verbose': 'verbose',
  '-h': 'help',
  '-n': 'dryRun',
  '-v': 'verbose',
};

/**
 * One store's line of the result: the plan, for a converted store the commits that the run made, and for a conversion
 * that stopped partway the step at which it stopped and the move commit made before it, if any.
 */
interface StoreReport {
  name: string | null;
  path: string;
  status: 'absent' | 'converted' | 'failed' | 'planned' | 'refused';
  refusals: ConversionRefusal[];
  conversion?: { moves: StoreConversion['moves']; writes: string[]; deletions: readonly string[] };
  commits?: { move?: string; rewrite: string };
  failure?: { step: string; message: string; moveCommit?: string };
}

/** Builds a store's report from its plan, listing the paths that a conversion writes rather than their text. */
function buildStoreReport(plan: ConversionPlan): StoreReport {
  const identity = { name: plan.name, path: plan.path };
  if (plan.status === 'absent') return { ...identity, status: 'absent', refusals: [] };
  if (plan.status === 'refused') return { ...identity, status: 'refused', refusals: plan.refusals };
  const { moves, writes, deletions } = plan.conversion;
  return {
    ...identity,
    status: 'planned',
    refusals: [],
    conversion: { moves, writes: Object.keys(writes), deletions },
  };
}

/** Builds a usage-error output (exit 2). */
function buildUsageError(message: string): CommandOutput {
  return { exitCode: 2, stdout: '', stderr: `kb convert: ${message}` };
}

/** Looks up the newest release and returns the refusal that it produces, as an object to spread into a plan's input. */
async function checkRelease(lookup: () => Promise<ReleaseLookup>): Promise<{ releaseRefusal?: ConversionRefusal }> {
  const releaseRefusal = findReleaseRefusal({ running: resolveSelfVersion(import.meta.url), latest: await lookup() });
  return releaseRefusal === undefined ? {} : { releaseRefusal };
}

/** Counts the reports of one status. */
function countStatus(reports: readonly StoreReport[], status: StoreReport['status']): number {
  return reports.filter((report) => report.status === status).length;
}

/** Describes a store's status in one phrase. */
function describeStatus(report: StoreReport): string {
  const { conversion, commits } = report;
  if (report.status === 'absent') return 'absent from this machine';
  if (report.status === 'refused') return `refused (${report.refusals.length})`;
  if (report.status === 'failed') return `stopped at "${report.failure?.step ?? 'an unknown step'}"`;
  if (conversion === undefined) return report.status;
  const counts = `${conversion.moves.length} moves, ${conversion.writes.length} writes, ${conversion.deletions.length} deletions`;
  return commits === undefined
    ? `would convert: ${counts}`
    : `converted: ${counts}, in ${commits.move === undefined ? `commit ${commits.rewrite}` : `commits ${commits.move} and ${commits.rewrite}`}`;
}

/** Describes where a conversion stopped, and how to return the store to its state before it. */
function formatApplyFailure(result: Extract<ApplyResult, { ok: false }>): string {
  const stopped = `kb convert: the conversion stopped at "${result.step}": ${result.message}\n`;
  if (result.moveCommit === undefined) return `${stopped}kb convert: the store has no new commit\n`;
  return (
    `${stopped}kb convert: the move commit ${result.moveCommit} was made; to return the store to its state before ` +
    'the conversion, discard its uncommitted changes, then run "git reset --keep HEAD~1"\n'
  );
}

/** Renders the reports as text: one line per store, its refusals, with `verbose` each change, and a closing line. */
function formatText(reports: readonly StoreReport[], options: ConvertOptions): string {
  const lines: string[] = [];
  for (const report of reports) {
    lines.push(`${report.name ?? report.path} (${report.path}): ${describeStatus(report)}`);
    for (const refusal of report.refusals) lines.push(`  refused  ${refusal.path}: ${refusal.reason}`);
    if (!options.verbose || report.conversion === undefined) continue;
    for (const move of report.conversion.moves) lines.push(`  move     ${move.from} -> ${move.to}`);
    for (const path of report.conversion.writes) lines.push(`  write    ${path}`);
    for (const path of report.conversion.deletions) lines.push(`  delete   ${path}`);
  }
  lines.push(`kb convert: ${summarize(reports, options)}`);
  return `${lines.join('\n')}\n`;
}

/** Summarizes the run in the closing line, naming the next step. */
function summarize(reports: readonly StoreReport[], options: ConvertOptions): string {
  if (!options.dryRun) {
    if (countStatus(reports, 'failed') > 0) return 'the conversion stopped partway; see the messages on stderr';
    return countStatus(reports, 'converted') > 0
      ? 'converted the store; run "prettier --write .", commit any change, and push once kb check passes'
      : 'the store was not converted; resolve each refusal, then run "kb convert" again';
  }
  const parts = [`${countStatus(reports, 'planned')} would convert`, `${countStatus(reports, 'refused')} refused`];
  if (options.all) parts.push(`${countStatus(reports, 'absent')} absent`);
  return `dry run, nothing written: ${parts.join(', ')}; run "kb convert" in a store's clone to convert it`;
}

// endregion | Helpers
