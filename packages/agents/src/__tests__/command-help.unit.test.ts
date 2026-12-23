import { describe, expect, it } from 'vitest';

import { findCommandHelp } from '../command-help.ts';

describe(findCommandHelp, () => {
  it('points validate to sync --dry-run for checking a declaration', () => {
    const help = findCommandHelp('validate');

    expect(help).toContain('Usage: codeassembly validate');
    expect(help).toContain('For a content author');
    expect(help).toContain('codeassembly sync --dry-run');
  });

  it('points sync to validate for checking an authored content root', () => {
    const help = findCommandHelp('sync');

    expect(help).toContain('Usage: codeassembly sync');
    expect(help).toContain('For a user of guidance');
    expect(help).toContain('codeassembly validate');
  });

  it('returns undefined for a command without help of its own, and for an inherited property name', () => {
    expect(findCommandHelp('status')).toBeUndefined();
    expect(findCommandHelp('toString')).toBeUndefined();
  });
});
