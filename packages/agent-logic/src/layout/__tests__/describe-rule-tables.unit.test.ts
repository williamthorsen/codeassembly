import { describe, expect, it } from 'vitest';

import { describeRuleRowTag, formatRuleRow, type RuleRowDescription } from '../describe-rule-tables.ts';

const members = { path: 'meta.ruleTables[0].rules[0]', result: 'greet', source: { start: 0, end: 1 } };
const rule: RuleRowDescription = { ...members, kind: 'rule', number: 2, condition: 'the user is new' };
const stated: RuleRowDescription = { ...members, kind: 'override', condition: 'the user is new', inferred: false };
const inferred: RuleRowDescription = { ...stated, inferred: true };
const fallback: RuleRowDescription = { ...members, kind: 'default' };

describe(describeRuleRowTag, () => {
  it.each<[string, RuleRowDescription, string | undefined]>([
    ['a rule', rule, undefined],
    ['a stated override', stated, 'Override'],
    ['an inferred override', inferred, 'Override, placement inferred'],
    ['the default', fallback, undefined],
  ])('returns the tag of %s', (_name, row, expected) => {
    expect(describeRuleRowTag(row)).toBe(expected);
  });
});

describe(formatRuleRow, () => {
  it.each<[string, RuleRowDescription, string]>([
    ['rule', rule, '2. when the user is new → greet'],
    ['override', stated, 'when the user is new → greet'],
    ['default', fallback, 'Otherwise → greet'],
  ])('formats a %s row', (_kind, row, expected) => {
    expect(formatRuleRow(row)).toBe(expected);
  });
});
