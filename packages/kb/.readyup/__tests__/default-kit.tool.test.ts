import { execFile } from 'node:child_process';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { describe, expect, it } from 'vitest';

import { STORE_MANIFEST_FILE } from '../../src/layout/index.ts';
import { scaffold } from '../../src/scaffold/scaffold.ts';
import { makeTempDir } from '../../src/test-utils/make-temp-dir.ts';

const COMPILED_KIT = join(import.meta.dirname, '..', 'kits', 'default.js');
const RDY = join(import.meta.dirname, '..', '..', 'node_modules', '.bin', 'rdy');

describe('the compiled default kit', () => {
  it.each(['legacy', 'memex'])(
    'passes a freshly scaffolded %s store when it runs from outside the package',
    async (layout) => {
      const store = await makeTempDir('kb-kit-store-');
      if (layout === 'memex') {
        await writeFile(join(store, STORE_MANIFEST_FILE), 'spec-version: 1\n');
      }
      await mkdir(join(store, '.kb'), { recursive: true });
      await scaffold({ storePath: store, name: 'probe' });
      const kitDir = await makeTempDir('kb-kit-');
      await copyFile(COMPILED_KIT, join(kitDir, 'default.js'));

      const failed = await runKit(join(kitDir, 'default.js'), store);

      expect(failed).toEqual([]);
    },
  );
});

// region | Helpers

/**
 * Runs a kit file against `store` and returns the name of each check that did not pass or skip. Throws when the report
 * does not list any check, so that a change to the report's shape fails the test rather than passing it.
 */
async function runKit(kitPath: string, store: string): Promise<string[]> {
  let stdout: string;
  try {
    ({ stdout } = await promisify(execFile)(RDY, ['run', '--file', kitPath, '--json'], { cwd: store }));
  } catch (error) {
    if (!isExecError(error)) throw error;
    ({ stdout } = error);
  }
  const report: unknown = JSON.parse(stdout);
  const checks = collectChecks(report);
  if (checks.length === 0) {
    throw new Error('The rdy report does not list any check; its shape may have changed');
  }
  return checks.filter((check) => check.status !== 'passed' && check.status !== 'skipped').map((check) => check.name);
}

/** Collects every check that the rdy JSON report lists, across its kits and checklists. */
function collectChecks(report: unknown): Array<{ name: string; status: string }> {
  const checks: Array<{ name: string; status: string }> = [];
  visit(report);
  return checks;

  function visit(node: unknown): void {
    if (Array.isArray(node)) {
      for (const item of node) visit(item);
      return;
    }
    if (typeof node !== 'object' || node === null) return;
    if ('checks' in node && Array.isArray(node.checks)) {
      for (const check of node.checks) {
        if (isCheck(check)) checks.push({ name: check.name, status: check.status });
      }
    }
    for (const value of Object.values(node)) visit(value);
  }
}

/** Reports whether a value is a check entry of the report. */
function isCheck(value: unknown): value is { name: string; status: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'name' in value &&
    typeof value.name === 'string' &&
    'status' in value &&
    typeof value.status === 'string'
  );
}

/** Reports whether a value is the rejection of `execFile`, which carries the child's stdout. */
function isExecError(value: unknown): value is { stdout: string } {
  return typeof value === 'object' && value !== null && 'stdout' in value && typeof value.stdout === 'string';
}

// endregion | Helpers
