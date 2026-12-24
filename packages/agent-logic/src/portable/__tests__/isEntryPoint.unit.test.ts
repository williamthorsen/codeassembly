import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isEntryPoint } from '../isEntryPoint.ts';

describe(isEntryPoint, () => {
  let directory: string;
  let script: string;

  beforeEach(() => {
    directory = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'is-entry-point-')));
    script = path.join(directory, 'script.ts');
    writeFileSync(script, '');
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it('returns true when the started script is the module', () => {
    expect(isEntryPoint(script, ['node', script])).toBe(true);
  });

  it('returns true when the script was started through a symlink to the module', () => {
    const link = path.join(directory, 'link.ts');
    symlinkSync(script, link);

    expect(isEntryPoint(script, ['node', link])).toBe(true);
  });

  it('returns false when another script was started', () => {
    const other = path.join(directory, 'other.ts');
    writeFileSync(other, '');

    expect(isEntryPoint(script, ['node', other])).toBe(false);
  });

  it('returns false when the started script does not exist', () => {
    expect(isEntryPoint(script, ['node', path.join(directory, 'missing.ts')])).toBe(false);
  });

  it('returns false when Node was started without a script', () => {
    expect(isEntryPoint(script, ['node'])).toBe(false);
  });
});
