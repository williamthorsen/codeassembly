import { describe, expect, it } from 'vitest';

import {
  clampSourcePaneWidthPx,
  findSourcePaneMaxWidthPx,
  SOURCE_PANE_MAX_WIDTH_PX,
  SOURCE_PANE_MIN_WIDTH_PX,
  stepSourcePaneWidthPx,
} from '../useSourcePaneLayout.ts';

describe(findSourcePaneMaxWidthPx, () => {
  it('leaves the canvas its minimum width', () => {
    expect(findSourcePaneMaxWidthPx(1000)).toBe(680);
  });

  it('caps the width in a wide workspace', () => {
    expect(findSourcePaneMaxWidthPx(3000)).toBe(SOURCE_PANE_MAX_WIDTH_PX);
  });

  it('keeps the minimum in a workspace too narrow for both', () => {
    expect(findSourcePaneMaxWidthPx(500)).toBe(SOURCE_PANE_MIN_WIDTH_PX);
  });

  it('applies the fixed maximum while the workspace is not measured', () => {
    expect(findSourcePaneMaxWidthPx(0)).toBe(SOURCE_PANE_MAX_WIDTH_PX);
  });
});

describe(clampSourcePaneWidthPx, () => {
  it('rounds a width within the limits to whole pixels', () => {
    expect(clampSourcePaneWidthPx(450.6, 1200)).toBe(451);
  });

  it('raises a width below the minimum', () => {
    expect(clampSourcePaneWidthPx(100, 1200)).toBe(SOURCE_PANE_MIN_WIDTH_PX);
  });

  it('lowers a width above the maximum', () => {
    expect(clampSourcePaneWidthPx(900, 1000)).toBe(680);
  });
});

describe(stepSourcePaneWidthPx, () => {
  it('widens the pane on the left arrow and narrows it on the right arrow', () => {
    expect(stepSourcePaneWidthPx('ArrowLeft', 400, 1200)).toBe(416);
    expect(stepSourcePaneWidthPx('ArrowRight', 400, 1200)).toBe(384);
  });

  it('sets the minimum on Home and the maximum on End', () => {
    expect(stepSourcePaneWidthPx('Home', 400, 1200)).toBe(SOURCE_PANE_MIN_WIDTH_PX);
    expect(stepSourcePaneWidthPx('End', 400, 1200)).toBe(880);
  });

  it('keeps a step within the limits', () => {
    expect(stepSourcePaneWidthPx('ArrowLeft', 680, 1000)).toBe(680);
  });

  it('ignores a key that does not resize the pane', () => {
    expect(stepSourcePaneWidthPx('ArrowUp', 400, 1200)).toBeUndefined();
  });
});
