import { describe, expect, it } from 'vitest';

import { buildVisualizationRows } from '../../visualizations/visualization-rows.ts';
import { buildPromptDocument, PROMPT_KIND, readPromptKind } from '../prompt-kind.ts';

describe(readPromptKind, () => {
  it('returns the kind and the name without `.md` of a prompt', () => {
    expect(readPromptKind('Reset passwords.md')).toStrictEqual({ kind: 'prompt', name: 'Reset passwords' });
  });

  it('returns undefined for `.md` alone and for a chart', () => {
    expect(readPromptKind('.md')).toBeUndefined();
    expect(readPromptKind('onboarding.prompt-logic.json')).toBeUndefined();
  });

  it('gives a Visualizations row of a stored prompt the prompt kind', () => {
    const storedFiles = [
      { name: 'Reset passwords.md', modifiedAt: '2026-03-03T00:00:00.000Z' },
      { name: 'onboarding.prompt-logic.json', modifiedAt: '2026-02-02T00:00:00.000Z' },
    ];

    const rows = buildVisualizationRows(storedFiles, [], { readKind: readPromptKind });

    expect(rows.map(({ name, kind }) => ({ name, kind }))).toStrictEqual([
      { name: 'Reset passwords', kind: 'prompt' },
      { name: 'onboarding', kind: 'chart' },
    ]);
  });
});

describe('PROMPT_KIND', () => {
  it('reads a stored prompt as a prompt document', () => {
    expect(PROMPT_KIND.read('greeter.md', 'Greet the user.', 3)).toStrictEqual(
      buildPromptDocument('greeter.md', 'Greet the user.', 3),
    );
    expect(buildPromptDocument('greeter.md', 'Greet the user.', 3)).toStrictEqual({
      kind: 'prompt',
      key: 3,
      name: 'greeter',
      fileName: 'greeter.md',
      text: 'Greet the user.',
    });
  });

  it('leaves a file that is not a prompt to open as a chart', () => {
    expect(PROMPT_KIND.read('greeter.prompt-logic.json', '{}', 3)).toBeUndefined();
  });
});
