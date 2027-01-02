/* eslint-disable testing-library/no-container, testing-library/no-node-access -- The drag starts on a React Flow
   edge element, which has no accessible query. */
// @vitest-environment happy-dom
import { fireEvent, render } from '@testing-library/react';
import { ReactFlow, ReactFlowProvider } from '@xyflow/react';
import { describe, expect, it, vi } from 'vitest';

import { EdgeDragPan } from '../EdgeDragPan.tsx';

describe(EdgeDragPan, () => {
  it('reports a drag that starts on an edge as a pan', () => {
    const onPan = vi.fn();
    const { container } = renderEdgeDragPan(onPan);

    dragFromEdge(container);

    expect(onPan).toHaveBeenCalledOnce();
  });

  it('stops following a drag once it unmounts', () => {
    const onPan = vi.fn();
    const { container, unmount } = renderEdgeDragPan(onPan);
    const edge = appendEdge(container);
    fireEvent.pointerDown(edge, { button: 0, clientX: 0, clientY: 0 });

    unmount();
    fireEvent.pointerMove(globalThis.window, { clientX: 50, clientY: 0 });

    expect(onPan).not.toHaveBeenCalled();
  });
});

// region | Helpers
/** Appends an element that the pane takes as a transition. */
function appendEdge(container: HTMLElement): HTMLElement {
  const pane = container.querySelector('.react-flow');
  if (pane === null) throw new Error('React Flow did not render its pane');
  const edge = document.createElement('div');
  edge.className = 'react-flow__edge';
  pane.append(edge);
  return edge;
}

/** Presses on an edge and moves past the drag threshold. */
function dragFromEdge(container: HTMLElement): void {
  const edge = appendEdge(container);
  fireEvent.pointerDown(edge, { button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(globalThis.window, { clientX: 50, clientY: 0 });
  fireEvent.pointerUp(globalThis.window);
}

/** Renders the pan handler inside an empty React Flow chart. */
function renderEdgeDragPan(onPan: () => void): ReturnType<typeof render> {
  return render(
    <ReactFlowProvider>
      <ReactFlow nodes={[]} edges={[]}>
        <EdgeDragPan onPan={onPan} />
      </ReactFlow>
    </ReactFlowProvider>,
  );
}
// endregion | Helpers
