import type { AgentLogicConfig, Finding, RuleTable } from '../schema/agent-logic-schema.ts';
import { listStates } from '../schema/config-traversal.ts';

/** The reason of the finding on a rule table that does not have a default. */
const NO_DEFAULT_REASON = 'The prompt does not say what applies when no rule matches.';

/** The reason of the finding on an override whose placement is inferred. */
const INFERRED_PLACEMENT_REASON = 'The prompt does not say whether this override applies before or after the rules.';

/**
 * Adds to the findings of each rule table, in place, an `unhandled-case` finding when the table does not have a
 * default, and an `inferred-resolution` finding for each override whose placement is inferred.
 */
export function addRuleTableFindings(config: AgentLogicConfig): void {
  for (const { state } of listStates(config)) {
    const tables = state.meta.ruleTables ?? [];
    for (const table of tables) {
      const generated = generateFindings(table);
      if (generated.length > 0) table.findings = [...(table.findings ?? []), ...generated];
    }
  }
}

// region | Helpers
/** Returns the findings that the table's structure implies, each quoting the passage that it concerns. */
function generateFindings(table: RuleTable): Finding[] {
  const findings: Finding[] = [];
  if (table.default === undefined) {
    findings.push({ kind: 'unhandled-case', sources: [{ ...table.source }], reason: NO_DEFAULT_REASON });
  }
  const overrides = table.overrides ?? [];
  for (const override of overrides) {
    if (override.inferred !== true) continue;
    findings.push({
      kind: 'inferred-resolution',
      sources: [{ ...override.source }],
      reason: INFERRED_PLACEMENT_REASON,
    });
  }
  return findings;
}
// endregion | Helpers
