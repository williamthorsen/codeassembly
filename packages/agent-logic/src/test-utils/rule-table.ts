import type { RuleTable } from '../schema/agent-logic-schema.ts';

/**
 * Builds a first-match rule table, fresh on each call so that a test may mutate it: an inferred override after the
 * rules, listed before a stated override before them, two rules, and a default. Every span lies inside
 * `MINIMAL_PROMPT`.
 */
export function buildRuleTable(): RuleTable {
  return {
    source: { start: 0, end: 38 },
    match: 'first',
    rules: [
      { condition: 'the user is new', result: 'greet them by name', source: { start: 0, end: 5 } },
      { condition: 'the user returns', result: 'welcome them back', source: { start: 6, end: 14 } },
    ],
    default: { result: 'say hello', source: { start: 16, end: 20 } },
    overrides: [
      {
        condition: 'the user is upset',
        result: 'apologize',
        source: { start: 21, end: 25 },
        placement: 'after',
        inferred: true,
      },
      { condition: 'it is a holiday', result: 'mention it', source: { start: 26, end: 37 }, placement: 'before' },
    ],
  };
}
