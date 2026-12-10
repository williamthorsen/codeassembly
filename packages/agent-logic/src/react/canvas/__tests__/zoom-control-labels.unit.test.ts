// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildZoomControlLabels } from '../zoom-control-labels.ts';

afterEach(() => {
  vi.restoreAllMocks();
});

describe(buildZoomControlLabels, () => {
  it('names Cmd+scroll on the zoom controls on macOS', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)');

    expect(buildZoomControlLabels()).toStrictEqual({
      'fit-view': { label: 'Fit view' },
      'zoom-in': { label: 'Zoom in', shortcut: 'Cmd+scroll' },
      'zoom-out': { label: 'Zoom out', shortcut: 'Cmd+scroll' },
    });
  });

  it('names Ctrl+scroll on the zoom controls off macOS', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Windows NT 10.0; Win64; x64)');

    expect(buildZoomControlLabels()['zoom-in']).toStrictEqual({ label: 'Zoom in', shortcut: 'Ctrl+scroll' });
  });
});
