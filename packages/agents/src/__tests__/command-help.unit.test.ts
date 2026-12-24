import { describe, expect, it } from 'vitest';

import { COMMAND_NAMES, type CommandName, findCommandHelp } from '../command-help.ts';

/** The options that each command reads, besides `--help`, which every help lists. */
const COMMAND_OPTIONS: Readonly<Record<CommandName, ReadonlyArray<string>>> = {
  'bundle-helpers': ['--content', '--check', 'esbuild'],
  generate: ['label-map', '--force'],
  init: ['--global', '--dry-run'],
  install: ['--harness', '--link', '--force', '--dry-run', '--override-writer'],
  library: ['list', 'show-collection', '--global', '--json'],
  sizes: ['--global'],
  status: ['--harness'],
  sync: ['--dry-run', '--check', '--global', '--harness', '--growth-ceiling-kib', '--override-writer', '--warn-only'],
  uninstall: ['--harness', '--force'],
  validate: ['--content', '--harness'],
};

describe(findCommandHelp, () => {
  it.each(COMMAND_NAMES)('gives %s a synopsis, options, and an example of its own', (command) => {
    const help = findCommandHelp(command);

    expect(help).toContain(`Usage: codeassembly ${command}`);
    expect(help).toContain('Options:');
    expect(help).toContain('--help, -h');
    expect(help).toContain(`Examples:\n  codeassembly ${command}`);
    const options = COMMAND_OPTIONS[command];
    for (const option of options) {
      expect(help).toContain(option);
    }
  });

  it('lists only the options that a command reads', () => {
    expect(findCommandHelp('status')).not.toContain('--link');
    expect(findCommandHelp('sizes')).not.toContain('--harness');
  });

  it('points validate to sync --dry-run for checking a declaration', () => {
    const help = findCommandHelp('validate');

    expect(help).toContain('For a content author');
    expect(help).toContain('codeassembly sync --dry-run');
  });

  it('points sync to validate for checking an authored content root', () => {
    const help = findCommandHelp('sync');

    expect(help).toContain('For a user of guidance');
    expect(help).toContain('codeassembly validate');
  });

  it('returns undefined for a name that is not a command, and for an inherited property name', () => {
    expect(findCommandHelp('bogus')).toBeUndefined();
    expect(findCommandHelp('toString')).toBeUndefined();
  });
});
