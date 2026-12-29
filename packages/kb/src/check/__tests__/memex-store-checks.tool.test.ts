import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { copyFixtureStore } from '../../test-utils/copy-fixture-store.ts';
import type { Finding } from '../../types.ts';
import { check } from '../check.ts';

const OBSERVATION_FILE = '01M8RGR080DGXHVM439037BC3H.md';
const SOURCE_PATH = 'records/sources/re-formatting--01M8QEDC0034P4T5WX0E11ZPGJ.md';

describe('memex store checks', () => {
  it('do not report anything for the memex fixture store', async () => {
    const kbRoot = await copyFixtureStore('memex');

    const result = await check({ kbRoot });

    expect(storeRules(result.findings)).toStrictEqual([]);
  });

  it('report a content/ folder at the store root', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await mkdir(join(kbRoot, 'content', 'events'), { recursive: true });

    const findings = await checkStore(kbRoot);

    expect(findings).toContainEqual(
      expect.objectContaining({ path: join(kbRoot, 'content'), rule: 'store.content-folder', scope: 'vault' }),
    );
  });

  it("report a store.yaml that does not declare the source kind's verbatim body", async () => {
    const kbRoot = await copyFixtureStore('memex');
    await editFile(kbRoot, 'store.yaml', (text) => text.replace('        verbatim: true\n', ''));

    const findings = await checkStore(kbRoot);

    expect(findings).toContainEqual(
      expect.objectContaining({
        path: join(kbRoot, 'store.yaml'),
        rule: 'store.declaration',
        message: expect.stringContaining('record-types.document.kinds.source'),
      }),
    );
  });

  it('report an observation outside records/observations/', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await mkdir(join(kbRoot, 'records', 'elsewhere'));
    await rename(
      join(kbRoot, 'records/observations', OBSERVATION_FILE),
      join(kbRoot, 'records/elsewhere', OBSERVATION_FILE),
    );

    const findings = await checkStore(kbRoot);

    expect(findings).toContainEqual(
      expect.objectContaining({
        path: join(kbRoot, 'records/elsewhere', OBSERVATION_FILE),
        rule: 'store.record-misplaced',
      }),
    );
  });

  it('report a schema copy that differs from the shipped schema, and one that is missing', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await editFile(kbRoot, 'schemas/observation.schema.json', (text) => text.replace('"title"', '"title" '));
    await rm(join(kbRoot, 'schemas/assertion.overlay.schema.json'));

    const findings = await checkStore(kbRoot);

    expect(findings.filter((finding) => finding.rule === 'store.schema-copy')).toStrictEqual([
      expect.objectContaining({
        path: join(kbRoot, 'schemas/assertion.overlay.schema.json'),
        message: expect.stringMatching(/is missing; run "kb scaffold --force"/),
      }),
      expect.objectContaining({
        path: join(kbRoot, 'schemas/observation.schema.json'),
        message: expect.stringMatching(/differs from the one that kb ships; run "kb scaffold --force"/),
      }),
    ]);
  });

  it('report a source whose document no longer matches its digest', async () => {
    const kbRoot = await copyFixtureStore('memex');
    await editFile(kbRoot, SOURCE_PATH, (text) => text.replace('reflows tables', 'reflows lists'));

    const findings = await checkStore(kbRoot);

    expect(findings).toContainEqual(
      expect.objectContaining({ path: join(kbRoot, SOURCE_PATH), rule: 'sources.body-changed' }),
    );
  });

  it('report each of two sources that share an external-id', async () => {
    const kbRoot = await copyFixtureStore('memex');
    const duplicatePath = 'records/sources/re-formatting--01M8QEDC0034P4T5WX0E11ZPGK.md';
    const original = await readFile(join(kbRoot, SOURCE_PATH), 'utf8');
    await writeFile(
      join(kbRoot, duplicatePath),
      original.replace('01M8QEDC0034P4T5WX0E11ZPGJ', '01M8QEDC0034P4T5WX0E11ZPGK'),
    );

    const findings = await checkStore(kbRoot);

    expect(
      findings.filter((finding) => finding.rule === 'sources.duplicate-external-id').map((finding) => finding.path),
    ).toStrictEqual([join(kbRoot, SOURCE_PATH), join(kbRoot, duplicatePath)].toSorted());
  });
});

// region | Helpers

/** Runs the check on a store and returns its findings. */
async function checkStore(kbRoot: string): Promise<readonly Finding[]> {
  return (await check({ kbRoot })).findings;
}

/** Rewrites a store file through `edit`. */
async function editFile(root: string, path: string, edit: (text: string) => string): Promise<void> {
  await writeFile(join(root, path), edit(await readFile(join(root, path), 'utf8')));
}

/** Lists the rules of the store checks among the findings. */
function storeRules(findings: readonly Finding[]): string[] {
  return findings
    .map((finding) => finding.rule)
    .filter((rule) => rule.startsWith('store.') || rule.startsWith('sources.'));
}

// endregion | Helpers
