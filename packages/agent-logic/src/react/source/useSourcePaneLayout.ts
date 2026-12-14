import { type RefObject, useCallback, useLayoutEffect, useState } from 'react';

/** The narrowest that the reader can make the source pane. */
export const SOURCE_PANE_MIN_WIDTH_PX = 320;

/** The widest that the reader can make the source pane, whatever the workspace's width. */
export const SOURCE_PANE_MAX_WIDTH_PX = 960;

/** The width that a widened source pane leaves to the canvas. */
const CANVAS_MIN_WIDTH_PX = 320;

/** The width by which one arrow key moves the source pane's edge. */
const KEY_STEP_PX = 16;

export interface SourcePaneLayoutOptions {
  /** The app's width for the pane, which controls it while it is defined. */
  widthPx: number | undefined;
  onWidthPxChange: ((widthPx: number) => void) | undefined;
  /** The app's collapsed state for the pane, which controls it while it is defined. */
  isCollapsed: boolean | undefined;
  onCollapsedChange: ((isCollapsed: boolean) => void) | undefined;
  workspaceRef: RefObject<HTMLElement | null>;
  paneRef: RefObject<HTMLElement | null>;
}

export interface SourcePaneLayout {
  /** The pane's width, clamped to the limits, or `undefined` while the stylesheet's default width applies. */
  widthPx: number | undefined;
  /** The width at which the pane renders, measured while the stylesheet's default width applies. */
  renderedWidthPx: number;
  minWidthPx: number;
  maxWidthPx: number;
  workspaceWidthPx: number;
  isCollapsed: boolean;
  resize: (widthPx: number) => void;
  setCollapsed: (isCollapsed: boolean) => void;
}

/** Returns a width clamped to the source pane's limits in a workspace of the given width, in whole pixels. */
export function clampSourcePaneWidthPx(widthPx: number, workspaceWidthPx: number): number {
  return Math.round(Math.min(Math.max(widthPx, SOURCE_PANE_MIN_WIDTH_PX), findSourcePaneMaxWidthPx(workspaceWidthPx)));
}

/**
 * Returns the widest that the source pane can be in a workspace of the given width, which leaves the canvas its
 * minimum; a workspace that is not yet measured reports 0, which leaves the fixed maximum.
 */
export function findSourcePaneMaxWidthPx(workspaceWidthPx: number): number {
  if (workspaceWidthPx <= 0) return SOURCE_PANE_MAX_WIDTH_PX;
  return Math.max(SOURCE_PANE_MIN_WIDTH_PX, Math.min(SOURCE_PANE_MAX_WIDTH_PX, workspaceWidthPx - CANVAS_MIN_WIDTH_PX));
}

/**
 * Returns the width that a key sets on the source pane's edge, or `undefined` for a key that does not resize it. The
 * pane is on the right, so the left arrow widens it.
 */
export function stepSourcePaneWidthPx(key: string, widthPx: number, workspaceWidthPx: number): number | undefined {
  switch (key) {
    case 'ArrowLeft':
      return clampSourcePaneWidthPx(widthPx + KEY_STEP_PX, workspaceWidthPx);
    case 'ArrowRight':
      return clampSourcePaneWidthPx(widthPx - KEY_STEP_PX, workspaceWidthPx);
    case 'End':
      return findSourcePaneMaxWidthPx(workspaceWidthPx);
    case 'Home':
      return SOURCE_PANE_MIN_WIDTH_PX;
    default:
      return undefined;
  }
}

/**
 * Holds the source pane's width and collapsed state, each controlled by the app while its prop is defined and held
 * here otherwise, and measures the workspace and the pane for the width's limits and its starting point.
 */
export function useSourcePaneLayout({
  widthPx: controlledWidthPx,
  onWidthPxChange,
  isCollapsed: controlledIsCollapsed,
  onCollapsedChange,
  workspaceRef,
  paneRef,
}: SourcePaneLayoutOptions): SourcePaneLayout {
  const [ownWidthPx, setOwnWidthPx] = useState<number | undefined>();
  const [ownIsCollapsed, setOwnIsCollapsed] = useState(false);
  const [workspaceWidthPx, setWorkspaceWidthPx] = useState(0);
  const [paneWidthPx, setPaneWidthPx] = useState(0);
  const isCollapsed = controlledIsCollapsed ?? ownIsCollapsed;
  const requestedWidthPx = controlledWidthPx ?? ownWidthPx;
  const widthPx =
    requestedWidthPx === undefined ? undefined : clampSourcePaneWidthPx(requestedWidthPx, workspaceWidthPx);
  const renderedWidthPx = widthPx ?? clampSourcePaneWidthPx(paneWidthPx, workspaceWidthPx);

  useLayoutEffect(() => {
    const workspace = workspaceRef.current ?? undefined;
    if (workspace === undefined) return;
    // Keep the narrowed type for the hoisted function below.
    const observed: HTMLElement = workspace;
    function measure(): void {
      setWorkspaceWidthPx(observed.getBoundingClientRect().width);
      // A collapsed pane is the rail, whose width is not a width to resize from.
      const pane = paneRef.current ?? undefined;
      if (pane !== undefined && !isCollapsed) setPaneWidthPx(pane.getBoundingClientRect().width);
    }

    measure();
    const resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(workspace);
    const pane = paneRef.current ?? undefined;
    if (pane !== undefined) resizeObserver.observe(pane);
    return () => {
      resizeObserver.disconnect();
    };
  }, [workspaceRef, paneRef, isCollapsed]);

  const resize = useCallback(
    (nextWidthPx: number) => {
      const clampedWidthPx = clampSourcePaneWidthPx(nextWidthPx, workspaceWidthPx);
      if (clampedWidthPx === renderedWidthPx) return;
      setOwnWidthPx(clampedWidthPx);
      onWidthPxChange?.(clampedWidthPx);
    },
    [onWidthPxChange, renderedWidthPx, workspaceWidthPx],
  );

  const setCollapsed = useCallback(
    (nextIsCollapsed: boolean) => {
      if (nextIsCollapsed === isCollapsed) return;
      setOwnIsCollapsed(nextIsCollapsed);
      onCollapsedChange?.(nextIsCollapsed);
    },
    [isCollapsed, onCollapsedChange],
  );

  return {
    widthPx,
    renderedWidthPx,
    minWidthPx: SOURCE_PANE_MIN_WIDTH_PX,
    maxWidthPx: findSourcePaneMaxWidthPx(workspaceWidthPx),
    workspaceWidthPx,
    isCollapsed,
    resize,
    setCollapsed,
  };
}
