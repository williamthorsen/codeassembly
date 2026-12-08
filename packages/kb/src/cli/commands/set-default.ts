import { homedir } from 'node:os';
import { join } from 'node:path';

import { describeError } from '@williamthorsen/toolbelt.errors';

import { tryLoadKbRegistry } from '../../discovery/load-registry.ts';
import { clearDefaultKb, setDefaultKb } from '../../discovery/set-default-kb.ts';
import type { KbRegistryEntry } from '../../types.ts';
import type { SelectKbPrompt } from '../select-kb-prompt.ts';
import type { CommandOutput } from './check.ts';

export const SET_DEFAULT_HELP = `Usage: kb set-default [name] [options]

Set, clear, or interactively choose the user-global default knowledge base:
the top-level default_kb pointer in ~/.agents/kb.yaml.

  kb set-default <name>   Set default_kb to the named registered KB.
  kb set-default --none   Clear default_kb.
  kb set-default          List the registered KBs and prompt for a choice
                          (including a "(none)" option to clear).

The name must be registered in ~/.agents/kb.yaml itself. A default_kb in
~/.agents/kb.local.yaml overrides the written value on this machine.

Options:
  --none        Clear the default knowledge base.
  -h, --help    Show this help.

Exit codes:
  0  default set or cleared, or the selection was cancelled
  2  usage error, an unregistered name, no registered KBs, or no name supplied
     when stdin is not interactive
`;

/**
 * Runs `kb set-default`: sets, clears, or interactively selects the user-global `default_kb`. The command validates and
 * lists names from the user-global registry alone, because other machines share that file and do not have this
 * machine's user-local entries; it reads no project overlay, so the chosen default resolves in every project context.
 * The picker is injected via `selectKb`, keeping the dispatcher free of terminal I/O; its absence means stdin is
 * non-interactive, making the no-argument form a usage error rather than a hang.
 */
export async function runSetDefault(input: {
  argv: readonly string[];
  home?: string;
  selectKb?: SelectKbPrompt;
}): Promise<CommandOutput> {
  let options: SetDefaultOptions;
  try {
    options = parseSetDefaultArgs(input.argv);
  } catch (error) {
    return buildUsageError(error);
  }

  if (options.help) {
    return { exitCode: 0, stdout: SET_DEFAULT_HELP, stderr: '' };
  }

  const home = input.home ?? homedir();
  const registryPath = join(home, '.agents', 'kb.yaml');
  // Load the user-local tier too, so that a malformed `kb.local.yaml` stops the command before it writes.
  const merged = await tryLoadKbRegistry({ home });
  const { config, error } =
    merged.error === undefined ? await tryLoadKbRegistry({ home, userLocalConfigPath: null }) : merged;
  if (error !== undefined) {
    return { exitCode: 2, stdout: '', stderr: `kb set-default: ${error}\n` };
  }
  if (options.none) {
    await clearDefaultKb({ registryPath });
    return buildWriteOutput({ home, written: undefined, stdout: 'The default knowledge base has been cleared.\n' });
  }

  const entries = config.entries;

  if (options.name !== null) {
    if (entries.length === 0) {
      return { exitCode: 2, stdout: '', stderr: buildNoStoresMessage() };
    }
    if (entries.every((entry) => entry.name !== options.name)) {
      return { exitCode: 2, stdout: '', stderr: buildNotRegisteredMessage(options.name, entries) };
    }
    await setDefaultKb({ registryPath, name: options.name });
    return buildWriteOutput({ home, written: options.name, stdout: buildSetConfirmation(options.name) });
  }

  if (input.selectKb === undefined) {
    return {
      exitCode: 2,
      stdout: '',
      stderr: `kb set-default: a knowledge base name is required when stdin is not interactive\n${SET_DEFAULT_HELP}`,
    };
  }
  if (entries.length === 0) {
    return { exitCode: 2, stdout: '', stderr: buildNoStoresMessage() };
  }

  const choice = await input.selectKb({
    entries,
    ...(config.defaultKb !== undefined && { currentDefaultName: config.defaultKb.name }),
  });
  if (choice.kind === 'cancel') {
    return { exitCode: 0, stdout: 'No changes made.\n', stderr: '' };
  }
  if (choice.kind === 'none') {
    await clearDefaultKb({ registryPath });
    return buildWriteOutput({ home, written: undefined, stdout: 'The default knowledge base has been cleared.\n' });
  }
  const chosen = entries[choice.index];
  if (chosen === undefined) {
    return { exitCode: 2, stdout: '', stderr: 'kb set-default: invalid selection\n' };
  }
  await setDefaultKb({ registryPath, name: chosen.name });
  return buildWriteOutput({ home, written: chosen.name, stdout: buildSetConfirmation(chosen.name) });
}

interface SetDefaultOptions {
  /** The positional KB name, or `null` when none was supplied (interactive form). */
  name: string | null;
  none: boolean;
  help: boolean;
}

/**
 * Parses `kb set-default` options. At most one positional name is accepted; `--none` clears. A name combined with
 * `--none`, a second positional, or an unknown flag throws with a usage-style message.
 */
export function parseSetDefaultArgs(argv: readonly string[]): SetDefaultOptions {
  let name: string | null = null;
  let none = false;
  let help = false;

  for (const arg of argv) {
    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--none') {
      none = true;
      continue;
    }
    if (arg.startsWith('-')) {
      throw new Error(`unknown flag: ${arg}`);
    }
    if (name !== null) {
      throw new Error('set-default accepts at most one knowledge base name');
    }
    name = arg;
  }

  if (name !== null && none) {
    throw new Error('a name cannot be combined with --none');
  }

  return { name, none, help };
}

// region | Helpers

/** Builds the "no registered KBs" usage error, directing the user to scaffold one first. */
function buildNoStoresMessage(): string {
  return 'kb set-default: the user-global registry does not contain any knowledge bases; run `kb create` first\n';
}

/** Builds the "name is not registered" usage error, listing the registered names. */
function buildNotRegisteredMessage(name: string, entries: readonly KbRegistryEntry[]): string {
  const names = entries.map((entry) => entry.name).join(', ');
  return `kb set-default: "${name}" is not a registered knowledge base (registered: ${names})\n`;
}

/** Builds the success line for a set, in completed-action voice. */
function buildSetConfirmation(name: string): string {
  return `Default knowledge base has been set to "${name}".\n`;
}

/** Builds a usage-error `CommandOutput` (exit 2) from a thrown parse error. */
function buildUsageError(error: unknown): CommandOutput {
  return { exitCode: 2, stdout: '', stderr: `kb set-default: ${describeError(error)}\n${SET_DEFAULT_HELP}` };
}

/**
 * Builds the success output of a write, adding a notice when this machine's effective default differs from the value
 * written, which only a user-local `default_kb` causes, and a warning when the registry no longer loads here.
 */
async function buildWriteOutput(input: {
  home: string;
  written: string | undefined;
  stdout: string;
}): Promise<CommandOutput> {
  const { config, error } = await tryLoadKbRegistry({ home: input.home });
  if (error !== undefined) {
    return { exitCode: 0, stdout: input.stdout, stderr: `kb set-default: warning: ${error}\n` };
  }
  const effective = config.defaultKb?.name;
  const userLocalPath = config.sources.userLocal;
  if (effective === undefined || effective === input.written || userLocalPath === undefined) {
    return { exitCode: 0, stdout: input.stdout, stderr: '' };
  }
  const notice = `${userLocalPath} sets default_kb to "${effective}", which overrides it on this machine.\n`;
  return { exitCode: 0, stdout: `${input.stdout}${notice}`, stderr: '' };
}

// endregion | Helpers
