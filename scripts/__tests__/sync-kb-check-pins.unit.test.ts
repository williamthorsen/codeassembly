import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  KB_CHECK_FILES,
  readKbPins,
  readPinnedVersions,
  rewriteKbPins,
  syncKbCheckPins,
} from '../sync-kb-check-pins.ts';

const HOOKS_TEXT = [
  '# Pins `prettier`, `readyup`, and `@williamthorsen/kb`.',
  'notes:',
  '  run: npx --yes @williamthorsen/kb@0.14.0 check',
  'setup:',
  '  run: npx --yes --package readyup@0.47.2 rdy run --url https://unpkg.com/@williamthorsen/kb@0.14.0/kit.js',
  'format:',
  '  run: npx --yes prettier@3.10.1 --check .',
  '',
].join('\n');

describe(readKbPins, () => {
  it('reads every kb pin in order', () => {
    expect(readKbPins(HOOKS_TEXT.replace('kb@0.14.0/kit', 'kb@0.13.0/kit'))).toStrictEqual(['0.14.0', '0.13.0']);
  });

  it('returns an empty list when the text does not pin kb', () => {
    expect(readKbPins('run: npx prettier@3.10.1 --check .')).toStrictEqual([]);
  });
});

describe(readPinnedVersions, () => {
  it('reads each pinned version', () => {
    expect(readPinnedVersions(HOOKS_TEXT)).toStrictEqual({ kb: '0.14.0', prettier: '3.10.1', readyup: '0.47.2' });
  });

  it('reports a pin that the text lacks as undefined', () => {
    expect(readPinnedVersions('run: npx prettier@3.10.1 --check .')).toStrictEqual({
      kb: undefined,
      prettier: '3.10.1',
      readyup: undefined,
    });
  });
});

describe(rewriteKbPins, () => {
  it('rewrites every kb pin and nothing else', () => {
    expect(rewriteKbPins(HOOKS_TEXT, '0.16.0')).toBe(HOOKS_TEXT.replaceAll('kb@0.14.0', 'kb@0.16.0'));
  });

  it('returns a current text unchanged', () => {
    expect(rewriteKbPins(HOOKS_TEXT, '0.14.0')).toBe(HOOKS_TEXT);
  });
});

describe(syncKbCheckPins, () => {
  let root: string | undefined;

  afterEach(() => {
    if (root !== undefined) rmSync(root, { recursive: true, force: true });
    root = undefined;
  });

  it('rewrites each stale file to the kb package version and reports the files written', () => {
    root = createRepo('0.16.0', [HOOKS_TEXT, HOOKS_TEXT.replaceAll('0.14.0', '0.16.0')]);

    expect(syncKbCheckPins(root)).toStrictEqual([KB_CHECK_FILES[0]]);
    for (const file of KB_CHECK_FILES) {
      expect(readPinnedVersions(readFileSync(path.join(root, file), 'utf8')).kb).toBe('0.16.0');
    }
  });

  it('throws, naming the file, when a file does not pin kb', () => {
    root = createRepo('0.16.0', [HOOKS_TEXT, 'run: npx prettier@3.10.1 --check .\n']);

    expect(() => syncKbCheckPins(root ?? '')).toThrow(KB_CHECK_FILES[1]);
  });
});

// region | Helpers

/** Creates a scratch repository whose kb package has the given version and whose check files have the given texts. */
function createRepo(version: string, texts: string[]): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'sync-kb-check-pins-'));
  writeRepoFile(dir, 'packages/kb/package.json', JSON.stringify({ version }));
  KB_CHECK_FILES.forEach((file, index) => writeRepoFile(dir, file, texts[index] ?? ''));
  return dir;
}

/** Writes a file under a scratch repository, creating its parent directories. */
function writeRepoFile(root: string, file: string, text: string): void {
  const filePath = path.join(root, file);
  mkdirSync(path.dirname(filePath), { recursive: true });
  writeFileSync(filePath, text);
}

// endregion | Helpers
