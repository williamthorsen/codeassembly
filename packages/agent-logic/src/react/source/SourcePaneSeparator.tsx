import { type KeyboardEvent, type PointerEvent, type ReactElement, type RefObject, useState } from 'react';

import { stepSourcePaneWidthPx } from './useSourcePaneLayout.ts';

export interface SourcePaneSeparatorProps {
  /** The id of the source pane, which the separator resizes. */
  paneId: string;
  paneRef: RefObject<HTMLElement | null>;
  widthPx: number;
  minWidthPx: number;
  maxWidthPx: number;
  workspaceWidthPx: number;
  onResize: (widthPx: number) => void;
  onCollapse: () => void;
  onDraggingChange: (isDragging: boolean) => void;
}

/**
 * The edge that the source pane shares with the canvas, as a window splitter: Dragging it or pressing an arrow key,
 * Home, or End resizes the pane, and Enter collapses it.
 */
export function SourcePaneSeparator({
  paneId,
  paneRef,
  widthPx,
  minWidthPx,
  maxWidthPx,
  workspaceWidthPx,
  onResize,
  onCollapse,
  onDraggingChange,
}: SourcePaneSeparatorProps): ReactElement {
  const [isDragging, setIsDragging] = useState(false);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      onCollapse();
      return;
    }
    const nextWidthPx = stepSourcePaneWidthPx(event.key, widthPx, workspaceWidthPx);
    if (nextWidthPx === undefined) return;
    event.preventDefault();
    onResize(nextWidthPx);
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    updateDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const pane = paneRef.current ?? undefined;
    if (!isDragging || pane === undefined) return;
    onResize(pane.getBoundingClientRect().right - event.clientX);
  }

  function endDrag(): void {
    if (isDragging) updateDragging(false);
  }

  function updateDragging(nextIsDragging: boolean): void {
    setIsDragging(nextIsDragging);
    onDraggingChange(nextIsDragging);
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label="Source pane width"
      aria-controls={paneId}
      aria-orientation="vertical"
      aria-valuenow={widthPx}
      aria-valuemin={minWidthPx}
      aria-valuemax={maxWidthPx}
      className={`statechart-workspace__separator${isDragging ? ' statechart-workspace__separator--dragging' : ''}`}
      onKeyDown={handleKeyDown}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
    />
  );
}
