import type { AriaLabelConfig } from '@xyflow/react';

import { buildZoomControlLabels, type ZoomControlLabel } from './zoom-control-labels.ts';

// The keys that the canvas offers on a focused element; React Flow's defaults name a Delete key that it does not.
const STATE_DESCRIPTION =
  "Press Enter or Space to select. Press Right arrow to move to the state's outgoing transitions, when it has any.";
const baseAriaLabelConfig = {
  'node.a11yDescription.default': STATE_DESCRIPTION,
  // React Flow describes a node with this text while keyboard access is enabled.
  'node.a11yDescription.keyboardDisabled': STATE_DESCRIPTION,
  'edge.a11yDescription.default':
    'Press Enter or Space to select. Press Up or Down arrow to move between transitions from the same state, or Left arrow to return to that state.',
} satisfies Partial<AriaLabelConfig>;

/**
 * Returns the canvas's labels. React Flow's controls show each label as their only tooltip, so the zoom buttons' labels
 * also name the shortcut.
 */
export function buildAriaLabelConfig(): Partial<AriaLabelConfig> {
  const labels = buildZoomControlLabels();
  return {
    ...baseAriaLabelConfig,
    'controls.fitView.ariaLabel': labels['fit-view'].label,
    'controls.zoomIn.ariaLabel': formatWithShortcut(labels['zoom-in']),
    'controls.zoomOut.ariaLabel': formatWithShortcut(labels['zoom-out']),
  };
}

// region | Helpers
/** Returns the label followed by its shortcut in parentheses, or the label alone. */
function formatWithShortcut({ label, shortcut }: ZoomControlLabel): string {
  return shortcut === undefined ? label : `${label} (${shortcut})`;
}
// endregion | Helpers
