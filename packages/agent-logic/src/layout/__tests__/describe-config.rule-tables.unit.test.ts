import { describe, expect, it } from 'vitest';

import { buildMinimalConfig } from '../../test-utils/minimal-config.ts';
import { buildRuleTable } from '../../test-utils/rule-table.ts';
import { describeConfig, formatRuleRow, nameElement, type RuleRowDescription } from '../describe-config.ts';

describe('describeConfig with rule tables', () => {
  it('lists the overrides placed before the rules, the numbered rules, the overrides placed after them, then the default', () => {
    const config = buildMinimalConfig();
    const { greeting } = config.states;
    if (greeting === undefined) throw new Error('fixture lacks greeting');
    greeting.meta.ruleTables = [buildRuleTable()];

    const [table] = describeConfig(config).states[1]?.ruleTables ?? [];

    expect(table?.path).toBe('states.greeting.meta.ruleTables[0]');
    expect(table?.match).toBe('first');
    expect(table?.rows.map(({ kind, number, result, inferred }) => [kind, number, result, inferred])).toStrictEqual([
      ['override', undefined, 'mention it', false],
      ['rule', 1, 'greet them by name', false],
      ['rule', 2, 'welcome them back', false],
      ['override', undefined, 'apologize', true],
      ['default', undefined, 'say hello', false],
    ]);
    expect(table?.rows[0]?.source).toStrictEqual({ start: 26, end: 37 });
  });

  it("lists a table's findings after its state's own, with the state as their element, and a root table's without one", () => {
    const config = buildMinimalConfig();
    const sources = [{ start: 0, end: 5 }];
    const { greeting } = config.states;
    if (greeting === undefined) throw new Error('fixture lacks greeting');
    greeting.meta.findings = [{ kind: 'contradiction', sources, reason: 'state' }];
    greeting.meta.ruleTables = [
      { ...buildRuleTable(), findings: [{ kind: 'unhandled-case', sources, reason: 'table' }] },
    ];
    config.meta.ruleTables = [{ ...buildRuleTable(), findings: [{ kind: 'unhandled-case', sources, reason: 'root' }] }];

    const { findings } = describeConfig(config);

    expect(
      findings.map(({ path, reason, element }) => [
        path,
        reason,
        element === undefined ? undefined : nameElement(element),
      ]),
    ).toStrictEqual([
      ['meta.ruleTables[0].findings[0]', 'root', undefined],
      ['states.greeting.meta.findings[0]', 'state', 'greeting'],
      ['states.greeting.meta.ruleTables[0].findings[0]', 'table', 'greeting'],
    ]);
  });
});

describe(formatRuleRow, () => {
  it.each<[RuleRowDescription['kind'], number | undefined, string]>([
    ['rule', 2, '2. when the user is new → greet'],
    ['override', undefined, 'when the user is new → greet'],
    ['default', undefined, 'Otherwise → greet'],
  ])('formats a %s row', (kind, number, expected) => {
    const row: RuleRowDescription = {
      kind,
      number,
      condition: kind === 'default' ? undefined : 'the user is new',
      result: 'greet',
      inferred: false,
      source: { start: 0, end: 1 },
    };

    expect(formatRuleRow(row)).toBe(expected);
  });
});
