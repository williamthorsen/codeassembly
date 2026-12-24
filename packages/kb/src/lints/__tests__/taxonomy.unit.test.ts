import { describe, expect, it } from 'vitest';

import type { KbConfig, StoreVisibility } from '../../config/config-schema.ts';
import { defaultKbConfig } from '../../config/default-config.ts';
import { ASSERTIONS_DIR, EVENTS_DIR } from '../../layout/index.ts';
import type { Taxonomy } from '../../taxonomy/taxonomy-schema.ts';
import { taxonomyFindings, type TaxonomyNote } from '../taxonomy.ts';

const TAXONOMY_PATH = '/store/.kb/taxonomy.yaml';

describe(taxonomyFindings, () => {
  it('reports nothing when the taxonomy does not declare any domains', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: [] });

    expect(findings).toEqual([]);
  });

  it('reports a shared store that does not declare any domains, once, as a vault-scoped warning', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: [], visibility: 'shared' });

    expect(findings).toEqual([
      expect.objectContaining({
        path: TAXONOMY_PATH,
        rule: 'taxonomy.missing',
        scope: 'vault',
        severity: 'warning',
      }),
    ]);
  });

  it('reports a shared store that does not contain any notes or declare any domains', () => {
    const findings = run({ notes: [], declared: [], visibility: 'shared' });

    expect(rulesIn(findings)).toEqual(['taxonomy.missing']);
  });

  it('does not report a missing taxonomy for a shared store that declares domains', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: ['engineering'], visibility: 'shared' });

    expect(findings).toEqual([]);
  });

  it('does not report a missing taxonomy for a private store', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: [], visibility: 'private' });

    expect(findings).toEqual([]);
  });

  it('reports nothing when every folder containing notes is declared', () => {
    const findings = run({
      notes: ['engineering/note.md', 'engineering/tooling/note.md'],
      declared: ['engineering', 'engineering/tooling'],
    });

    expect(findings).toEqual([]);
  });

  it('reports a folder containing notes that the taxonomy does not declare as a domain', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: ['languages'] });

    expect(rulesIn(findings)).toContain('taxonomy.undeclared');
    expect(messageFor(findings, 'taxonomy.undeclared')).toContain('"engineering"');
  });

  it('reports a declared domain that does not contain any notes', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: ['engineering', 'languages'] });

    expect(messageFor(findings, 'taxonomy.unused')).toContain('"languages"');
  });

  it('does not report a grouping domain whose descendants contain notes', () => {
    const findings = run({
      notes: ['engineering/tooling/versioning/note.md'],
      declared: ['engineering', 'engineering/tooling', 'engineering/tooling/versioning'],
    });

    expect(findings).toEqual([]);
  });

  it('reports a declared domain whose parent is undeclared', () => {
    const findings = run({ notes: ['engineering/tooling/note.md'], declared: ['engineering/tooling'] });

    expect(messageFor(findings, 'taxonomy.orphan')).toBe(
      'domain "engineering/tooling" is declared but its parent "engineering" is not',
    );
  });

  it('does not report a top-level domain as an orphan', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: ['engineering'] });

    expect(rulesIn(findings)).not.toContain('taxonomy.orphan');
  });

  it('ignores event records when deriving observed domains', () => {
    const findings = taxonomyFindings({
      notes: [{ relativePath: `${EVENTS_DIR}/01JABC.md` }, { relativePath: `${ASSERTIONS_DIR}/engineering/note.md` }],
      taxonomy: buildTaxonomy(['engineering']),
      config: defaultKbConfig,
      taxonomyPath: TAXONOMY_PATH,
    });

    expect(findings).toEqual([]);
  });

  it('ignores a note directly in the assertions root', () => {
    const findings = run({ notes: ['Loose.md'], declared: ['engineering'], extraNotes: ['engineering/note.md'] });

    expect(findings).toEqual([]);
  });

  it('does not report a declared domain inside an excluded subtree as unused', () => {
    const config: KbConfig = { ...defaultKbConfig, exclude: [`${ASSERTIONS_DIR}/drafts/**`] };

    const findings = taxonomyFindings({
      notes: [{ relativePath: `${ASSERTIONS_DIR}/engineering/note.md` }],
      taxonomy: buildTaxonomy(['engineering', 'drafts']),
      config,
      taxonomyPath: TAXONOMY_PATH,
    });

    expect(findings).toEqual([]);
  });

  it('reports every finding against the taxonomy file, vault-scoped and as a warning', () => {
    const findings = run({ notes: ['engineering/note.md'], declared: ['languages/rust'] });

    expect(findings.length).toBeGreaterThan(0);
    for (const finding of findings) {
      expect(finding).toMatchObject({ path: TAXONOMY_PATH, scope: 'vault', severity: 'warning' });
      expect(finding.line).toBeUndefined();
    }
  });

  it('orders each rule by domain, so the report is stable across runs', () => {
    const findings = run({
      notes: ['tools/note.md', 'engineering/note.md', 'languages/note.md'],
      declared: ['other'],
    });

    expect(
      findings.filter((finding) => finding.rule === 'taxonomy.undeclared').map((finding) => finding.message),
    ).toEqual([
      'folder "engineering" contains notes but is not declared as a domain',
      'folder "languages" contains notes but is not declared as a domain',
      'folder "tools" contains notes but is not declared as a domain',
    ]);
  });
});

// region | Helpers

/** Builds a taxonomy declaring each path under `domains:` without a description. */
function buildTaxonomy(paths: readonly string[]): Taxonomy {
  return new Map(paths.map((path) => [path, { description: '', provisional: false }]));
}

/** Reads the message of the single finding whose rule is `rule`. */
function messageFor(findings: readonly { rule: string; message: string }[], rule: string): string | undefined {
  return findings.find((finding) => finding.rule === rule)?.message;
}

/** Runs the rules over assertions-root-relative note paths and declared domains, in a store of the given visibility. */
function run(input: {
  notes: readonly string[];
  declared: readonly string[];
  extraNotes?: readonly string[];
  visibility?: StoreVisibility;
}) {
  const paths = [...input.notes, ...(input.extraNotes ?? [])];
  const notes: TaxonomyNote[] = paths.map((path) => ({ relativePath: `${ASSERTIONS_DIR}/${path}` }));
  return taxonomyFindings({
    notes,
    taxonomy: buildTaxonomy(input.declared),
    config: { ...defaultKbConfig, visibility: input.visibility ?? defaultKbConfig.visibility },
    taxonomyPath: TAXONOMY_PATH,
  });
}

/** Lists the rule codes present in a finding set. */
function rulesIn(findings: readonly { rule: string }[]): string[] {
  return findings.map((finding) => finding.rule);
}

// endregion | Helpers
