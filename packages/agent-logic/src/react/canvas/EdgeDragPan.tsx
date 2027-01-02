import { useReactFlowStoreApi } from '@xyflow/react';
import { useEffect } from 'react';

import type { StateFlowNode, TransitionFlowEdge } from '../../layout/to-flow-elements.ts';

// How far, in screen pixels, a press on a transition moves before it pans rather than clicks.
const DRAG_THRESHOLD = 3;

interface Point {
  x: number;
  y: number;
}

/**
 * Pans the canvas when a drag starts on a transition, which React Flow's own panning skips because it marks every edge
 * as not panning, and reports the move to `onPan`. A press that does not move stays a click, which selects the edge.
 */
export function EdgeDragPan({ onPan }: { onPan: () => void }): null {
  const { optionsStore } = useReactFlowStoreApi<StateFlowNode, TransitionFlowEdge>();

  useEffect(() => {
    const pane = optionsStore.getState().domNode;
    if (pane === null) return;

    let drag: { origin: Point; last: Point; isDragging: boolean } | undefined;

    function handlePointerDown(down: PointerEvent): void {
      if (down.button !== 0 || !(down.target instanceof Element) || down.target.closest('.react-flow__edge') === null) {
        return;
      }
      const origin = { x: down.clientX, y: down.clientY };
      drag = { origin, last: origin, isDragging: false };
      globalThis.addEventListener('pointermove', handlePointerMove);
      globalThis.addEventListener('pointerup', handlePointerUp);
      // A drag that the browser cancels ends as one that the reader releases.
      globalThis.addEventListener('pointercancel', handlePointerUp);
    }
    function handlePointerMove(move: PointerEvent): void {
      if (drag === undefined) return;
      const { origin, last } = drag;
      if (!drag.isDragging && Math.hypot(move.clientX - origin.x, move.clientY - origin.y) < DRAG_THRESHOLD) return;
      if (!drag.isDragging) onPan();
      drag.isDragging = true;
      void optionsStore.getState().panBy({ x: move.clientX - last.x, y: move.clientY - last.y });
      drag.last = { x: move.clientX, y: move.clientY };
    }
    function handlePointerUp(): void {
      const wasDragging = drag?.isDragging === true;
      drag = undefined;
      globalThis.removeEventListener('pointermove', handlePointerMove);
      globalThis.removeEventListener('pointerup', handlePointerUp);
      globalThis.removeEventListener('pointercancel', handlePointerUp);
      // Swallow the click that ends a drag, so that a pan does not also select the edge.
      if (wasDragging) globalThis.addEventListener('click', stopClick, { capture: true, once: true });
    }

    pane.addEventListener('pointerdown', handlePointerDown);
    // An unmount in the middle of a drag removes the drag's listeners as well as the pane's.
    return () => {
      pane.removeEventListener('pointerdown', handlePointerDown);
      globalThis.removeEventListener('pointermove', handlePointerMove);
      globalThis.removeEventListener('pointerup', handlePointerUp);
      globalThis.removeEventListener('pointercancel', handlePointerUp);
      globalThis.removeEventListener('click', stopClick, { capture: true });
    };
  }, [onPan, optionsStore]);

  return null;
}

// region | Helpers
/** Stops a click from reaching anything else. */
function stopClick(event: MouseEvent): void {
  event.stopPropagation();
  event.preventDefault();
}
// endregion | Helpers
