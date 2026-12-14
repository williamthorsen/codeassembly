// @vitest-environment happy-dom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FindingKindTag } from '../FindingKindTag.tsx';

describe(FindingKindTag, () => {
  it.each([
    ['contradiction', 'Contradiction', 'danger'],
    ['inferred-resolution', 'Ambiguity resolved', 'information'],
    ['unhandled-case', 'Unhandled case', 'warning'],
    ['unused-input', 'Unused input', 'warning'],
  ] as const)('labels a %s and fills it in the %s tone', (kind, label, tone) => {
    render(<FindingKindTag kind={kind} />);

    expect(screen.getByText(label)).toHaveClass('statechart-messages__kind', `statechart-messages__kind--${tone}`);
  });
});
