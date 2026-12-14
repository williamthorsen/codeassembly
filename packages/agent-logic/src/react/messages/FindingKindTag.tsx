import type { ReactElement } from 'react';

import type { FindingKind } from '../../schema/agent-logic-schema.ts';

/** The tag that names a finding's kind, filled in the tone of that kind. */
export function FindingKindTag({ kind }: { kind: FindingKind }): ReactElement {
  return (
    <span className={`statechart-messages__kind statechart-messages__kind--${KIND_TONES[kind]}`}>
      {KIND_LABELS[kind]}
    </span>
  );
}

// region | Helpers
const KIND_LABELS: Record<FindingKind, string> = {
  contradiction: 'Contradiction',
  'inferred-resolution': 'Ambiguity resolved',
  'unhandled-case': 'Unhandled case',
  'unused-input': 'Unused input',
};

/** A finding does not have a severity, so its kind decides the tone. */
const KIND_TONES: Record<FindingKind, 'danger' | 'information' | 'warning'> = {
  contradiction: 'danger',
  'inferred-resolution': 'information',
  'unhandled-case': 'warning',
  'unused-input': 'warning',
};
// endregion | Helpers
