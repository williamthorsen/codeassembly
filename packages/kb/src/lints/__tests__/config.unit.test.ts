import { describe, expect, it } from 'vitest';

import type { KbConfig } from '../../config/config-schema.ts';
import { defaultKbConfig } from '../../config/default-config.ts';
import { configFindings } from '../config.ts';

const CONFIG_PATH = '/store/.kb/config.yaml';

describe(configFindings, () => {
  it('reports nothing for a declared domain store', () => {
    expect(run({ scope: 'Cooking notes.', kind: 'domain' })).toEqual([]);
  });

  it('reports nothing for a declared project store', () => {
    expect(run({ scope: 'Notes about kb.', kind: 'project', repo: 'williamthorsen/codeassembly' })).toEqual([]);
  });

  it('reports a missing scope and a missing kind for a store that declares neither', () => {
    expect(rulesIn(run({}))).toEqual(['config.scope-missing', 'config.kind-missing']);
  });

  it('reports a project store without a repo', () => {
    expect(rulesIn(run({ scope: 'Notes about kb.', kind: 'project' }))).toEqual(['config.repo-missing']);
  });

  it('reports a domain store that declares a repo', () => {
    expect(rulesIn(run({ scope: 'Cooking notes.', kind: 'domain', repo: 'williamthorsen/cookbook' }))).toEqual([
      'config.repo-unexpected',
    ]);
  });

  it('reports only the missing kind for a store that declares a repo without a kind', () => {
    expect(rulesIn(run({ scope: 'Notes about kb.', repo: 'williamthorsen/codeassembly' }))).toEqual([
      'config.kind-missing',
    ]);
  });

  it('reports every finding as a vault-scoped warning against the config file', () => {
    const findings = run({});

    for (const finding of findings) {
      expect(finding).toMatchObject({ path: CONFIG_PATH, scope: 'vault', severity: 'warning' });
    }
  });
});

// region | Helpers

/** Runs the lint over the default config with `declared` laid over it. */
function run(declared: Partial<KbConfig>) {
  return configFindings({ config: { ...defaultKbConfig, ...declared }, configPath: CONFIG_PATH });
}

/** Lists the rule of each finding, in order. */
function rulesIn(findings: readonly { rule: string }[]): string[] {
  return findings.map((finding) => finding.rule);
}

// endregion | Helpers
