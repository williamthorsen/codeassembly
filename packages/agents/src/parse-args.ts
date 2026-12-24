/* eslint n/no-process-exit: off */
/* eslint unicorn/no-process-exit: off */
import process from 'node:process';

import { ALL_HARNESS_IDS } from './lib/harness.ts';
import type { HarnessId, InstallOptions } from './lib/types.ts';
import { USAGE_ERROR_EXIT_CODE } from './lib/usage-error.ts';

const HARNESS_ARG_VALUES: ReadonlyArray<string> = [...ALL_HARNESS_IDS, 'all'];

/** Widened to `string` so that an arbitrary value tests without a type assertion. */
const VALID_HARNESS_IDS: ReadonlySet<string> = new Set(HARNESS_ARG_VALUES);

/** The flags that take no value and only set a boolean. */
const SWITCH_NAMES = [
  'check',
  'dry-run',
  'force',
  'global',
  'help',
  'json',
  'link',
  'override-writer',
  'version',
  'warn-only',
] as const;

type SwitchName = (typeof SWITCH_NAMES)[number];

type FlagName = SwitchName | 'content' | 'growth-ceiling-kib' | 'harness' | 'output-style';

/** Whether a usage error is skipped rather than reported, because the arguments ask for help. */
interface UsageContext {
  readonly isLenient: boolean;
}

/** Widened to `string` so that any flag name tests without a type assertion. */
const SWITCH_NAME_SET: ReadonlySet<string> = new Set(SWITCH_NAMES);

export const HARNESS_ARG_LIST = HARNESS_ARG_VALUES.join(', ');

/** Reports whether `args`, the arguments after the program name, ask for help anywhere among them. */
export function isHelpRequested(args: ReadonlyArray<string>): boolean {
  return args.some((arg) => arg === '--help' || arg === '-h');
}

/**
 * Parses CLI arguments into a structured options object. A usage error exits, unless the arguments ask for help: Help
 * is then printed whatever else the arguments contain, so the error is skipped.
 */
export function parseArgs(argv: ReadonlyArray<string>): {
  command: string;
  subcommand: string;
  operand: string;
  options: InstallOptions;
  check: boolean;
  content: string | undefined;
  help: boolean;
  version: boolean;
  global: boolean;
  growthCeilingKib: string | undefined;
  json: boolean;
  warnOnly: boolean;
} {
  const args = argv.slice(2);
  const usage = { isLenient: isHelpRequested(args) };
  let command = '';
  let subcommand = '';
  let operand = '';
  let content: string | undefined;
  let harness: InstallOptions['harness'] = 'all';
  let growthCeilingKib: string | undefined;
  const switches = new Set<SwitchName>();

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!arg) continue;

    const flag = parseFlag(arg);
    if (flag !== null && isSwitch(flag)) {
      switches.add(flag);
      continue;
    }
    switch (flag) {
      case 'content': {
        const result = parseValueArg(args, i, { expected: '<dir>', flag: '--content', usage });
        content = result.value;
        i = result.nextIndex;
        break;
      }
      case 'growth-ceiling-kib': {
        const result = parseValueArg(args, i, {
          expected: 'a positive integer of KiB',
          flag: '--growth-ceiling-kib',
          usage,
        });
        growthCeilingKib = result.value;
        i = result.nextIndex;
        break;
      }
      case 'output-style':
        // `configureStreamStyles` has already validated the value; only the spaced form consumes the next argument.
        if (!arg.includes('='))
          i = parseValueArg(args, i, { expected: 'auto, plain, rich', flag: '--output-style', usage }).nextIndex;
        break;
      case 'harness': {
        const result = parseHarnessArg(args, i, usage);
        harness = result.harness;
        i = result.nextIndex;
        break;
      }
      default:
        if (arg.startsWith('-')) {
          reportUsageError(`Unknown option "${arg}"`, usage);
        } else if (!command) {
          command = arg;
        } else if (!subcommand) {
          subcommand = arg;
        } else if (!operand) {
          operand = arg;
        }
    }
  }

  return {
    command,
    subcommand,
    operand,
    options: {
      harness,
      link: switches.has('link'),
      force: switches.has('force'),
      dryRun: switches.has('dry-run'),
      shouldOverrideWriter: switches.has('override-writer'),
    },
    check: switches.has('check'),
    content,
    help: usage.isLenient,
    version: switches.has('version'),
    global: switches.has('global'),
    growthCeilingKib,
    json: switches.has('json'),
    warnOnly: switches.has('warn-only'),
  };
}

// region | Helpers

/** Reports whether `flag` takes no value. */
function isSwitch(flag: FlagName): flag is SwitchName {
  return SWITCH_NAME_SET.has(flag);
}

/** Reports whether `value` names a harness or `all`. */
function isValidHarness(value: string): value is HarnessId | 'all' {
  return VALID_HARNESS_IDS.has(value);
}

/** Maps an argument to the flag that it names, or `null` when it does not name one. */
function parseFlag(arg: string): FlagName | null {
  if (arg.startsWith('--output-style=')) return 'output-style';
  const flags: Record<string, FlagName> = {
    '--help': 'help',
    '-h': 'help',
    '--version': 'version',
    '-V': 'version',
    '--link': 'link',
    '--force': 'force',
    '--dry-run': 'dry-run',
    '--global': 'global',
    '--json': 'json',
    '--override-writer': 'override-writer',
    '--warn-only': 'warn-only',
    '--check': 'check',
    '--content': 'content',
    '--growth-ceiling-kib': 'growth-ceiling-kib',
    '--harness': 'harness',
    '--output-style': 'output-style',
  };
  return flags[arg] ?? null;
}

/**
 * Reads the `--harness` value, reporting the valid options when it does not name a harness, and falling back to `all`.
 */
function parseHarnessArg(
  args: ReadonlyArray<string>,
  index: number,
  usage: UsageContext,
): { harness: HarnessId | 'all'; nextIndex: number } {
  const { value, nextIndex } = parseValueArg(args, index, { expected: HARNESS_ARG_LIST, flag: '--harness', usage });
  if (value === undefined) {
    return { harness: 'all', nextIndex };
  }
  if (!isValidHarness(value)) {
    reportUsageError(`Invalid harness "${value}". Valid options: ${HARNESS_ARG_LIST}`, usage);
    return { harness: 'all', nextIndex };
  }
  return { harness: value, nextIndex };
}

/**
 * Reads the value following a value-taking flag, reporting an attributed error when the flag stands alone. A flag that
 * stands alone yields `undefined` and does not consume the next argument.
 */
function parseValueArg(
  args: ReadonlyArray<string>,
  index: number,
  { expected, flag, usage }: { expected: string; flag: string; usage: UsageContext },
): { value: string | undefined; nextIndex: number } {
  const nextArg = args[index + 1];
  if (!nextArg || nextArg.startsWith('--')) {
    reportUsageError(`${flag} requires a value (${expected})`, usage);
    return { value: undefined, nextIndex: index };
  }
  return { value: nextArg, nextIndex: index + 1 };
}

/** Prints a usage error and exits, unless `usage` is lenient because the arguments ask for help. */
function reportUsageError(message: string, usage: UsageContext): void {
  if (usage.isLenient) {
    return;
  }
  console.error(`Error: ${message}`);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

// endregion | Helpers
