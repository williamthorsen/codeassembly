import { type KeyboardEvent, type PointerEvent, type ReactElement, useRef, useState } from 'react';

import { stepSourcePaneWidthPx } from './useSourcePaneLayout.ts';

export interface SourcePaneSeparatorProps {
  /** The id of the source pane, which the separator resizes. */
  paneId: string;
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
  widthPx,
  minWidthPx,
  maxWidthPx,
  workspaceWidthPx,
  onResize,
  onCollapse,
  onDraggingChange,
}: SourcePaneSeparatorProps): ReactElement {
  const [isDragging, setIsDragging] = useState(false);
  // Measure a drag from where it started, so that the edge stays where the pointer grabbed it.
  const dragStartRef = useRef<{ widthPx: number; clientX: number } | undefined>(undefined);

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
    dragStartRef.current = { widthPx, clientX: event.clientX };
    updateDragging(true);
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>): void {
    const dragStart = dragStartRef.current;
    if (!isDragging || dragStart === undefined) return;
    onResize(dragStart.widthPx + dragStart.clientX - event.clientX);
  }

  function endDrag(): void {
    dragStartRef.current = undefined;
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
