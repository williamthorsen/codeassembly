import { describe, expect, it } from 'vitest';

import { formatRuleRow, type RuleRowDescription } from '../describe-rule-tables.ts';

describe(formatRuleRow, () => {
  it.each<[RuleRowDescription['kind'], number | undefined, string]>([
    ['rule', 2, '2. when the user is new → greet'],
    ['override', undefined, 'when the user is new → greet'],
    ['default', undefined, 'Otherwise → greet'],
  ])('formats a %s row', (kind, number, expected) => {
    const row: RuleRowDescription = {
      kind,
      path: 'meta.ruleTables[0].rules[0]',
      number,
      condition: kind === 'default' ? undefined : 'the user is new',
      result: 'greet',
      inferred: false,
      source: { start: 0, end: 1 },
    };

    expect(formatRuleRow(row)).toBe(expected);
  });
});
