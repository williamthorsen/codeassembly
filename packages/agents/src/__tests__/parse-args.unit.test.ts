import { ProcessExitError, silenceConsole, throwOnProcessExit } from '@williamthorsen/toolbelt.vitest';
import { describe, expect, it } from 'vitest';

import { isHelpRequested, parseArgs } from '../parse-args.ts';

describe(parseArgs, () => {
  it('exits 2 on an unknown option when help is not requested', () => {
    using _exit = throwOnProcessExit();
    using silent = silenceConsole(['error']);

    expect(() => parseArgs(argv('install', '--bogus'))).toThrow(new ProcessExitError(2));
    expect(silent.error).toHaveBeenCalledWith('Error: Unknown option "--bogus"');
  });

  it('skips usage errors and keeps the command when help is requested', () => {
    using silent = silenceConsole(['error']);

    const parsed = parseArgs(argv('status', '--bogus', '--harness', 'nope', '--content', '--help'));

    expect(parsed).toMatchObject({ command: 'status', content: undefined, help: true, options: { harness: 'all' } });
    expect(silent.error).not.toHaveBeenCalled();
  });

  it('counts a --help that follows a value-taking flag as help rather than as its value', () => {
    const parsed = parseArgs(argv('sync', '--harness', '-h'));

    expect(parsed).toMatchObject({ command: 'sync', help: true, options: { harness: 'all' } });
  });

  it('returns the positional after the subcommand as the operand', () => {
    const parsed = parseArgs(argv('library', 'show-collection', 'recommended', '--json'));

    expect(parsed).toMatchObject({ command: 'library', subcommand: 'show-collection', operand: 'recommended' });
  });

  it('returns an empty operand when only a command and a subcommand are given', () => {
    expect(parseArgs(argv('library', 'list')).operand).toBe('');
  });
});

describe(isHelpRequested, () => {
  it('finds --help or -h anywhere among the arguments', () => {
    expect(isHelpRequested(['install', '--force', '-h'])).toBe(true);
    expect(isHelpRequested(['--help'])).toBe(true);
    expect(isHelpRequested(['install', '--force'])).toBe(false);
  });
});

// region | Helpers

/** Builds a `process.argv` for `args`, led by the runtime and script paths that `parseArgs` skips. */
function argv(...args: Array<string>): Array<string> {
  return ['node', 'codeassembly', ...args];
}

// endregion | Helpers
