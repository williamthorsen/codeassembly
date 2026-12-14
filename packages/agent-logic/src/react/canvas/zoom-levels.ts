import { type FitViewOptions, getViewportForBounds, type Rect } from '@xyflow/react';

import type { FlowNameSite } from '../../layout/to-flow-elements.ts';

/** How much of the canvas's text is drawn at a zoom: all of it, only the 14px text, or none, leaving shapes. */
export type DetailLevel = 'all-text' | 'large-text' | 'shapes';

// Text is drawn while it renders at 9px or more on screen at 100% browser zoom: 14px text from this on-screen zoom,
// 12px text from the next.
export const LARGE_TEXT_MIN_ZOOM = 9 / 14;
export const SMALL_TEXT_MIN_ZOOM = 9 / 12;

/** The zoom at which a state shown as a box is centred when clicked. */
export const READING_ZOOM = 1;

// The top padding leaves 24px of screen room for the root's flow name, which sits above the chart's bounds.
export const FIT_PADDING: NonNullable<FitViewOptions['padding']> = {
  top: '40px',
  right: '16px',
  bottom: '16px',
  left: '16px',
};

// The ratios that a 2x display reports at 80% and 90% browser zoom, which no 1x browser zoom preset or OS display scale
// produces.
const TWO_X_ZOOMED_OUT_RATIOS = [1.6, 1.8];

/**
 * Estimates the browser zoom from the device pixel ratio, which is the display's scale times the browser zoom, by
 * assuming a display scale of 2 when the ratio is 2 or more or is one that only a zoomed-out 2x display reports, and 1
 * otherwise. A 1x display at 200% or more therefore reads as unzoomed, a 2x display at 75% or less reads as a 1x
 * display zoomed in, and a fractional display scale reads as browser zoom.
 */
export function estimateBrowserZoom(devicePixelRatio: number): number {
  const isTwoX =
    devicePixelRatio >= 2 || TWO_X_ZOOMED_OUT_RATIOS.some((ratio) => Math.abs(devicePixelRatio - ratio) < 0.01);
  return isTwoX ? devicePixelRatio / 2 : devicePixelRatio;
}

/** Returns the detail level at an on-screen zoom: the canvas zoom times the browser zoom. */
export function findDetailLevel(zoom: number): DetailLevel {
  if (zoom >= SMALL_TEXT_MIN_ZOOM) return 'all-text';
  if (zoom >= LARGE_TEXT_MIN_ZOOM) return 'large-text';
  return 'shapes';
}

// The screen metrics of a box's name in `styles.css`, which holds it at a fixed screen size: its line, its padding, and
// the narrowest text worth drawing, about four characters and the ellipsis.
export const BOX_NAME_LINE_HEIGHT = 14;
export const BOX_NAME_PADDING_BLOCK = 2;
export const BOX_NAME_PADDING_INLINE = 4;
const BOX_NAME_MIN_TEXT_WIDTH = 40;

// A card's inline padding and its glyphs' size and gap, in canvas units, as `styles.css` draws them.
export const CARD_PADDING_INLINE = 12;
export const GLYPH_SIZE = 16;
export const GLYPH_GAP = 4;

/**
 * Reports whether a box's name fits inside the box at a zoom: whether the box's screen height holds a line of the name
 * and its padding, and whether its screen width, less the room that its glyphs take in canvas units, holds the padding
 * and the narrowest text worth drawing.
 */
export function canFitBoxName(box: { width: number; height: number }, glyphRoom: number, zoom: number): boolean {
  const fitsHeight = box.height * zoom >= BOX_NAME_LINE_HEIGHT + 2 * BOX_NAME_PADDING_BLOCK;
  const fitsWidth = (box.width - glyphRoom) * zoom >= BOX_NAME_MIN_TEXT_WIDTH + 2 * BOX_NAME_PADDING_INLINE;
  return fitsHeight && fitsWidth;
}

/** Counts the lines of a box's name that the box's screen height holds inside the name's padding; at least one. */
export function countBoxNameLines(boxHeight: number, zoom: number): number {
  const lines = Math.floor((boxHeight * zoom - 2 * BOX_NAME_PADDING_BLOCK) / BOX_NAME_LINE_HEIGHT);
  return Math.max(1, lines);
}

/**
 * Returns the width, in canvas units, that a card's glyphs take at its right edge: the card's padding, the glyphs, and a
 * gap before them; none without glyphs.
 */
export function measureGlyphRoom(glyphCount: number): number {
  if (glyphCount === 0) return 0;
  return CARD_PADDING_INLINE + glyphCount * GLYPH_SIZE + (glyphCount - 1) * GLYPH_GAP + GLYPH_GAP;
}

/** The screen height of a flow's name, its padding included, which `styles.css` holds at every zoom. */
export const FLOW_NAME_HEIGHT = 24;

// The flow name's average character width and maximum width in `styles.css`, at its fixed screen size.
const FLOW_NAME_CHARACTER_WIDTH = 7.5;
export const FLOW_NAME_MAX_WIDTH = 360;
const FLOW_NAME_GAP = 12;

/** Estimates the screen width of a flow's name. */
export function estimateFlowNameWidth(name: string): number {
  return Math.min(FLOW_NAME_MAX_WIDTH, Math.ceil(name.length * FLOW_NAME_CHARACTER_WIDTH));
}

/** Where a flow's name sits at a zoom: how far, in canvas units, it moves right, and whether it is shown at all. */
export interface FlowNamePlacement {
  shift: number;
  isShown: boolean;
}

/**
 * Returns where each flow's name sits at a zoom. Each name sits above its flow's top edge at a fixed screen size and,
 * taking the flows in order, moves past every name already placed that it would overlap. A name that would then start
 * at or past its flow's right edge would name nothing, so it is hidden, and later names do not move past it.
 */
export function placeFlowNames(sites: readonly FlowNameSite[], zoom: number): Map<string, FlowNamePlacement> {
  const placed: Array<{ left: number; right: number; top: number }> = [];
  const placements = new Map<string, FlowNamePlacement>();
  for (const { id, name, x, y, width: flowWidth } of sites) {
    const width = estimateFlowNameWidth(name);
    const top = y * zoom - FLOW_NAME_HEIGHT;
    let left = x * zoom;
    let blocker = findBlocker(placed, left, left + width, top);
    while (blocker !== undefined) {
      left = blocker.right + FLOW_NAME_GAP;
      blocker = findBlocker(placed, left, left + width, top);
    }
    const isShown = left < (x + flowWidth) * zoom;
    if (isShown) placed.push({ left, right: left + width, top });
    placements.set(id, { shift: isShown ? (left - x * zoom) / zoom : 0, isShown });
  }
  return placements;
}

/** Returns the zoom that fits the bounds in a canvas of the given size, capped at the reading zoom. */
export function findFitZoom(bounds: Rect, width: number, height: number): number {
  if (width <= 0 || height <= 0 || bounds.width <= 0 || bounds.height <= 0) return READING_ZOOM;
  return getViewportForBounds(bounds, width, height, Number.MIN_VALUE, READING_ZOOM, FIT_PADDING).zoom;
}

// region | Helpers
/** Returns a placed name that a name spanning the given screen box would overlap or come within the gap of. */
function findBlocker(
  placed: ReadonlyArray<{ left: number; right: number; top: number }>,
  left: number,
  right: number,
  top: number,
): { left: number; right: number; top: number } | undefined {
  return placed.find(
    (other) =>
      left < other.right + FLOW_NAME_GAP &&
      other.left < right + FLOW_NAME_GAP &&
      top < other.top + FLOW_NAME_HEIGHT &&
      other.top < top + FLOW_NAME_HEIGHT,
  );
}
// endregion | Helpers
