import { useReactFlowStoreApi } from '@xyflow/react';
import { useEffect } from 'react';

import type { StateFlowNode, TransitionFlowEdge } from '../../layout/to-flow-elements.ts';

// How far, in screen pixels, a press on a transition moves before it pans rather than clicks.
const DRAG_THRESHOLD = 3;

/**
 * Pans the canvas when a drag starts on a transition, which React Flow's own panning skips because it marks every edge
 * as not panning, and reports the move to `onPan`. A press that does not move stays a click, which selects the edge.
 */
export function EdgeDragPan({ onPan }: { onPan: () => void }): null {
  const { optionsStore } = useReactFlowStoreApi<StateFlowNode, TransitionFlowEdge>();

  useEffect(() => {
    const pane = optionsStore.getState().domNode;
    if (pane === null) return;

    function handlePointerDown(down: PointerEvent): void {
      if (down.button !== 0 || !(down.target instanceof Element) || down.target.closest('.react-flow__edge') === null) {
        return;
      }
      let last = { x: down.clientX, y: down.clientY };
      let isDragging = false;

      function handlePointerMove(move: PointerEvent): void {
        if (!isDragging && Math.hypot(move.clientX - down.clientX, move.clientY - down.clientY) < DRAG_THRESHOLD)
          return;
        if (!isDragging) onPan();
        isDragging = true;
        void optionsStore.getState().panBy({ x: move.clientX - last.x, y: move.clientY - last.y });
        last = { x: move.clientX, y: move.clientY };
      }
      function handlePointerUp(): void {
        globalThis.removeEventListener('pointermove', handlePointerMove);
        globalThis.removeEventListener('pointerup', handlePointerUp);
        globalThis.removeEventListener('pointercancel', handlePointerUp);
        // Swallow the click that ends a drag, so that a pan does not also select the edge.
        if (isDragging) globalThis.addEventListener('click', stopClick, { capture: true, once: true });
      }
      globalThis.addEventListener('pointermove', handlePointerMove);
      globalThis.addEventListener('pointerup', handlePointerUp);
      // A drag that the browser cancels ends as one that the reader releases.
      globalThis.addEventListener('pointercancel', handlePointerUp);
    }

    pane.addEventListener('pointerdown', handlePointerDown);
    return () => {
      pane.removeEventListener('pointerdown', handlePointerDown);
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
