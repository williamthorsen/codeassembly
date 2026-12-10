import type { ZoomControlProps } from '../slots.ts';

/** A zoom control's accessible name, and the pointer shortcut that does the same, when it has one. */
export interface ZoomControlLabel {
  label: string;
  shortcut?: string;
}

/**
 * Returns the label of each zoom control, naming the zoom shortcut on the zoom buttons. The key is the one that React
 * Flow's default `zoomActivationKeyCode` picks, by the same user-agent test.
 */
export function buildZoomControlLabels(): Record<ZoomControlProps['control'], ZoomControlLabel> {
  const zoomKey = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac') ? 'Cmd' : 'Ctrl';
  const shortcut = `${zoomKey}+scroll`;
  return {
    'fit-view': { label: 'Fit view' },
    'zoom-in': { label: 'Zoom in', shortcut },
    'zoom-out': { label: 'Zoom out', shortcut },
  };
}
