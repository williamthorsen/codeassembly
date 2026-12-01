import type { KbConfig } from '../config/config-schema.ts';
import type { Finding } from '../types.ts';

/**
 * Reports what a store's `.kb/config.yaml` leaves undeclared or contradicts about what the store is for:
 * `config.scope-missing` and `config.kind-missing` for an absent `scope` or `kind`, `config.repo-missing` for a
 * `project` store without a `repo`, and `config.repo-unexpected` for a `domain` store with one. All are vault-scoped
 * warnings, so a store that predates the keys is reported without failing the run.
 */
export function configFindings(input: {
  config: KbConfig;
  /** Absolute path of `.kb/config.yaml`, which every finding is reported against. */
  configPath: string;
}): Finding[] {
  const { config, configPath } = input;
  const findings: Finding[] = [];

  if (config.scope === undefined) {
    findings.push(
      buildFinding(configPath, 'scope-missing', 'declare `scope`: one sentence stating what belongs in this store'),
    );
  }

  if (config.kind === undefined) {
    findings.push(
      buildFinding(
        configPath,
        'kind-missing',
        'declare `kind`: `project` for a store that serves one repository, or `domain` for a subject area',
      ),
    );
  } else if (config.kind === 'project' && config.repo === undefined) {
    findings.push(
      buildFinding(
        configPath,
        'repo-missing',
        'declare `repo` as `owner/name`: a `project` store names its repository',
      ),
    );
  } else if (config.kind === 'domain' && config.repo !== undefined) {
    findings.push(
      buildFinding(
        configPath,
        'repo-unexpected',
        'remove `repo`, or declare `kind: project`: a `domain` store does not serve a repository',
      ),
    );
  }

  return findings;
}

// region | Helpers

/** Builds a vault-scoped `config.*` warning against `.kb/config.yaml`. */
function buildFinding(configPath: string, rule: string, message: string): Finding {
  return { path: configPath, scope: 'vault', rule: `config.${rule}`, severity: 'warning', message };
}

// endregion | Helpers
