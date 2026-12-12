import type { Finding, RuleDefault, RuleOverride, RuleTable, Span } from '../schema/agent-logic-schema.ts';
import { formatPath } from '../schema/validate-config.ts';

/** What the viewer shows of a rule table: its match policy and its rows in evaluation order. */
export interface RuleTableDescription {
  /** Formatted path into the config, unique among rule tables. */
  path: string;
  match: 'first' | 'all';
  /** The overrides placed before the rules, the rules, the overrides placed after them, then the default. */
  rows: RuleRowDescription[];
  source: Span;
}

/** What the viewer shows of a row of a rule table. */
export interface RuleRowDescription {
  kind: 'default' | 'override' | 'rule';
  /** Formatted path into the config, unique among rows. */
  path: string;
  /** The rule's position in evaluation order, from 1; absent for an override and the default. */
  number: number | undefined;
  /** Absent for the default. */
  condition: string | undefined;
  result: string;
  /** Whether the row is an override whose placement the prompt does not state. */
  inferred: boolean;
  source: Span;
}

/** States a rule table's match policy. */
export function describeMatchPolicy(match: RuleTableDescription['match']): string {
  return match === 'first' ? 'First match wins' : 'All matches apply';
}

/** Describes the rule tables of a state at a path, in the order of its list. */
export function describeRuleTables(tables: RuleTable[] | undefined, path: PropertyKey[]): RuleTableDescription[] {
  return (tables ?? []).map((table, index) => {
    const tablePath = [...path, 'meta', 'ruleTables', index];
    return {
      path: formatPath(tablePath),
      match: table.match,
      rows: describeRuleRows(table, tablePath),
      source: table.source,
    };
  });
}

/**
 * Formats a row of a rule table as the viewer shows it after the row's marks: a numbered rule, an override's condition
 * and result, or the default.
 */
export function formatRuleRow({ kind, number, condition, result }: RuleRowDescription): string {
  if (kind === 'default') return `Otherwise → ${result}`;
  const rule = `when ${condition ?? ''} → ${result}`;
  return kind === 'rule' ? `${number ?? ''}. ${rule}` : rule;
}

/** Lists the findings of a state's rule tables, each table's with the path of its list. */
export function listRuleTableFindings(
  tables: RuleTable[] | undefined,
  path: PropertyKey[],
): { listPath: PropertyKey[]; list: Finding[] | undefined }[] {
  return (tables ?? []).map(({ findings }, index) => ({
    listPath: [...path, 'meta', 'ruleTables', index, 'findings'],
    list: findings,
  }));
}

/** Lists the passages of rule tables: each table's own, then each of its rows'. */
export function listRuleTableSpans(tables: RuleTableDescription[]): Span[] {
  return tables.flatMap(({ source, rows }) => [source, ...rows.map((row) => row.source)]);
}

// region | Helpers
/** Describes a rule table's default as its last row; absent when the table has none. */
function describeDefault(fallback: RuleDefault | undefined, tablePath: PropertyKey[]): RuleRowDescription[] {
  if (fallback === undefined) return [];
  return [
    {
      kind: 'default',
      path: formatPath([...tablePath, 'default']),
      number: undefined,
      condition: undefined,
      result: fallback.result,
      inferred: false,
      source: fallback.source,
    },
  ];
}

/** Describes the overrides of a rule table at one placement as rows, in the order of their list. */
function describeOverrides(
  overrides: RuleOverride[],
  placement: RuleOverride['placement'],
  tablePath: PropertyKey[],
): RuleRowDescription[] {
  return overrides.flatMap(
    ({ condition, result, source, inferred, placement: rowPlacement }, index): RuleRowDescription[] =>
      rowPlacement === placement
        ? [
            {
              kind: 'override',
              path: formatPath([...tablePath, 'overrides', index]),
              number: undefined,
              condition,
              result,
              inferred: inferred === true,
              source,
            },
          ]
        : [],
  );
}

/** Describes the rows of a rule table in display order. */
function describeRuleRows(table: RuleTable, tablePath: PropertyKey[]): RuleRowDescription[] {
  const overrides = table.overrides ?? [];
  const rules = table.rules.map(({ condition, result, source }, index): RuleRowDescription => ({
    kind: 'rule',
    path: formatPath([...tablePath, 'rules', index]),
    number: index + 1,
    condition,
    result,
    inferred: false,
    source,
  }));
  return [
    ...describeOverrides(overrides, 'before', tablePath),
    ...rules,
    ...describeOverrides(overrides, 'after', tablePath),
    ...describeDefault(table.default, tablePath),
  ];
}
// endregion | Helpers
