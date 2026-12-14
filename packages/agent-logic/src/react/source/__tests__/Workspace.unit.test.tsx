// @vitest-environment happy-dom
import { fireEvent, render, type RenderResult, screen, within } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import type { ReactElement, ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { describeConfig } from '../../../layout/describe-config.ts';
import { buildMinimalConfig } from '../../../test-utils/minimal-config.ts';
import type { StatechartCanvasProps } from '../../canvas/StatechartCanvas.tsx';
import type { ChartLayout } from '../../hooks/useChartLayout.ts';
import { TestButton, TestLink, TestZoomControl } from '../../test-utils/slots.tsx';
import { Workspace, type WorkspaceProps } from '../Workspace.tsx';

const CONFIG = buildMinimalConfig();
const DESCRIPTION = describeConfig(CONFIG);
const LAID_OUT: ChartLayout = { key: 1, elements: { nodes: [], edges: [] } };

describe(Workspace, () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("describes the selected element in the inspector, with its states rendered through the app's link", () => {
    renderWorkspace({ selectedPath: 'states.greeting' });

    expect(screen.getByRole('heading', { name: 'greeting' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'done' })).toHaveAttribute('data-test-link');
  });

  it('reports a failed layout in place of the canvas', () => {
    renderWorkspace({ layout: { key: 1, error: 'ELK ran out of memory' } });

    expect(screen.getByText('The layout failed (ELK ran out of memory).')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pan' })).not.toBeInTheDocument();
  });

  it('redraws the source line when the canvas pans', async () => {
    renderWorkspace({ selectedPath: 'states.greeting' });
    const requestFrame = vi.spyOn(globalThis, 'requestAnimationFrame');

    await userEvent.click(screen.getByRole('button', { name: 'Pan' }));

    expect(requestFrame).toHaveBeenCalled();
  });

  it('renders the messages panel with the canvas', () => {
    renderWorkspace({ messages: <p>No messages</p> });

    expect(screen.getByRole('button', { name: 'Pan' })).toBeInTheDocument();
    expect(screen.getByText('No messages')).toBeInTheDocument();
  });

  it("passes the app's zoom control to the canvas", () => {
    renderWorkspace({ ZoomControl: TestZoomControl });

    expect(screen.getByRole('button', { name: 'Fit view' })).toHaveAttribute('data-test-control', 'fit-view');
  });

  it("renders the inspector and the prompt within the app's frames", () => {
    renderWorkspace({ selectedPath: 'states.greeting', SourcePaneFrame: SourceFrame, PromptFrame });

    const sourceFrame = screen.getByRole('group', { name: 'Source pane frame' });
    const promptFrame = within(sourceFrame).getByRole('group', { name: 'Prompt frame' });
    expect(within(sourceFrame).getByRole('heading', { name: 'greeting' })).toBeInTheDocument();
    expect(within(promptFrame).getByRole('region', { name: 'Prompt' })).toBeInTheDocument();
    expect(within(promptFrame).queryByRole('heading', { name: 'greeting' })).not.toBeInTheDocument();
  });

  describe('source pane layout', () => {
    it("keeps the stylesheet's width while neither the reader nor the app sets one", () => {
      const { container } = renderWorkspace({});

      expect(readPaneWidth(container)).toBe('');
    });

    it("renders the app's width, clamped to the pane's limits", () => {
      stubWorkspaceWidth(1000);
      const { container, rerender } = renderWorkspace({ sourcePaneWidthPx: 500 });

      expect(readPaneWidth(container)).toBe('500px');

      rerender(buildWorkspace({ sourcePaneWidthPx: 900 }));

      expect(readPaneWidth(container)).toBe('680px');
    });

    it('exposes the edge as a separator with the width and its limits', () => {
      stubWorkspaceWidth(1200);
      renderWorkspace({});

      const separator = screen.getByRole('separator', { name: 'Source pane width' });
      expect(separator).toHaveAttribute('aria-orientation', 'vertical');
      // eslint-disable-next-line jest-dom/prefer-to-have-value -- `toHaveValue` reads form controls, not a separator's `aria-valuenow`.
      expect(separator).toHaveAttribute('aria-valuenow', '400');
      expect(separator).toHaveAttribute('aria-valuemin', '320');
      expect(separator).toHaveAttribute('aria-valuemax', '880');
    });

    it('resizes the pane from the keyboard, starting at its rendered width', async () => {
      stubWorkspaceWidth(1200);
      const onSourcePaneWidthPxChange = vi.fn();
      const { container } = renderWorkspace({ onSourcePaneWidthPxChange });
      const separator = screen.getByRole('separator', { name: 'Source pane width' });

      separator.focus();
      await userEvent.keyboard('{ArrowLeft}');
      expect(onSourcePaneWidthPxChange).toHaveBeenLastCalledWith(416);
      expect(readPaneWidth(container)).toBe('416px');

      await userEvent.keyboard('{End}');
      expect(onSourcePaneWidthPxChange).toHaveBeenLastCalledWith(880);

      await userEvent.keyboard('{Home}');
      expect(onSourcePaneWidthPxChange).toHaveBeenLastCalledWith(320);
      // eslint-disable-next-line jest-dom/prefer-to-have-value -- `toHaveValue` reads form controls, not a separator's `aria-valuenow`.
      expect(separator).toHaveAttribute('aria-valuenow', '320');
    });

    it('does not report a step that leaves the width unchanged', async () => {
      stubWorkspaceWidth(1200);
      const onSourcePaneWidthPxChange = vi.fn();
      renderWorkspace({ sourcePaneWidthPx: 320, onSourcePaneWidthPxChange });

      screen.getByRole('separator', { name: 'Source pane width' }).focus();
      await userEvent.keyboard('{ArrowRight}');

      expect(onSourcePaneWidthPxChange).not.toHaveBeenCalled();
    });

    it("reports a resize without overriding the app's width", async () => {
      stubWorkspaceWidth(1200);
      const onSourcePaneWidthPxChange = vi.fn();
      const { container } = renderWorkspace({ sourcePaneWidthPx: 500, onSourcePaneWidthPxChange });

      screen.getByRole('separator', { name: 'Source pane width' }).focus();
      await userEvent.keyboard('{ArrowLeft}');

      expect(onSourcePaneWidthPxChange).toHaveBeenCalledWith(516);
      expect(readPaneWidth(container)).toBe('500px');
    });

    it('resizes the pane by the distance that its edge is dragged', () => {
      stubWorkspaceWidth(1200);
      const onSourcePaneWidthPxChange = vi.fn();
      renderWorkspace({ onSourcePaneWidthPxChange });
      const separator = screen.getByRole('separator', { name: 'Source pane width' });

      // Grab the edge 6px inside the pane's border, which the drag must not add to the width.
      fireEvent.pointerDown(separator, { button: 0, pointerId: 1, clientX: 806 });
      fireEvent.pointerMove(separator, { pointerId: 1, clientX: 706 });
      fireEvent.pointerUp(separator, { pointerId: 1, clientX: 706 });
      fireEvent.pointerMove(separator, { pointerId: 1, clientX: 606 });

      expect(onSourcePaneWidthPxChange).toHaveBeenCalledTimes(1);
      expect(onSourcePaneWidthPxChange).toHaveBeenCalledWith(500);
    });

    it('collapses the pane on Enter on its edge', async () => {
      const onSourcePaneCollapsedChange = vi.fn();
      renderWorkspace({ selectedPath: 'states.greeting', onSourcePaneCollapsedChange });

      screen.getByRole('separator', { name: 'Source pane width' }).focus();
      await userEvent.keyboard('{Enter}');

      expect(onSourcePaneCollapsedChange).toHaveBeenCalledWith(true);
      expect(screen.queryByRole('heading', { name: 'greeting' })).not.toBeInTheDocument();
      expect(screen.queryByRole('separator')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Source pane' })).toHaveFocus();
    });

    it('collapses the pane from its toggle and expands it to its previous width', async () => {
      stubWorkspaceWidth(1200);
      const onSourcePaneCollapsedChange = vi.fn();
      const { container } = renderWorkspace({ selectedPath: 'states.greeting', onSourcePaneCollapsedChange });
      screen.getByRole('separator', { name: 'Source pane width' }).focus();
      await userEvent.keyboard('{ArrowLeft}');
      const toggle = screen.getByRole('button', { name: 'Source pane' });
      expect(toggle).toHaveAttribute('aria-expanded', 'true');

      await userEvent.click(toggle);

      expect(onSourcePaneCollapsedChange).toHaveBeenLastCalledWith(true);
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('heading', { name: 'greeting' })).not.toBeInTheDocument();

      await userEvent.click(toggle);

      expect(onSourcePaneCollapsedChange).toHaveBeenLastCalledWith(false);
      expect(screen.getByRole('heading', { name: 'greeting' })).toBeInTheDocument();
      expect(readPaneWidth(container)).toBe('416px');
    });

    it("reports a toggle without overriding the app's collapsed state", async () => {
      const onSourcePaneCollapsedChange = vi.fn();
      renderWorkspace({ selectedPath: 'states.greeting', isSourcePaneCollapsed: false, onSourcePaneCollapsedChange });

      await userEvent.click(screen.getByRole('button', { name: 'Source pane' }));

      expect(onSourcePaneCollapsedChange).toHaveBeenCalledWith(true);
      expect(screen.getByRole('heading', { name: 'greeting' })).toBeInTheDocument();
    });

    it("hides the inspector and the prompt while the app's state collapses the pane", () => {
      renderWorkspace({ selectedPath: 'states.greeting', isSourcePaneCollapsed: true });

      expect(screen.queryByRole('heading', { name: 'greeting' })).not.toBeInTheDocument();
      expect(screen.queryByRole('region', { name: 'Prompt' })).not.toBeInTheDocument();
    });
  });
});

// region | Helpers
/** Stands in for the canvas, with a button that reports a pan and the app's fit-view control when it has one. */
function FakeCanvas({ onViewportChange, ZoomControl }: StatechartCanvasProps): ReactElement {
  return (
    <div className="statechart-canvas">
      <button type="button" onClick={() => onViewportChange?.()}>
        Pan
      </button>
      {ZoomControl === undefined ? undefined : (
        <ZoomControl control="fit-view" label="Fit view" disabled={false} onClick={vi.fn()} />
      )}
    </div>
  );
}

/** Stands in for an app's prompt frame, such as a tour's anchor. */
function PromptFrame({ children }: { children: ReactNode }): ReactElement {
  return (
    <div role="group" aria-label="Prompt frame">
      {children}
    </div>
  );
}

/** Builds the workspace on the minimal config, with a fake canvas, the test button, and a marked test link. */
function buildWorkspace(props: Partial<WorkspaceProps>): ReactElement {
  return (
    <Workspace
      config={CONFIG}
      description={DESCRIPTION}
      layout={LAID_OUT}
      selectedPath={undefined}
      shownPassages={[]}
      onSelect={vi.fn()}
      renderKey={() => undefined}
      Button={TestButton}
      LinkButton={TestLink}
      Canvas={FakeCanvas}
      {...props}
    />
  );
}

/** Returns the source pane's width that the workspace sets, or an empty string when it sets none. */
function readPaneWidth(container: HTMLElement): string {
  // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access -- The width is a custom property on the workspace, which no accessible query reaches.
  const workspace = container.querySelector<HTMLElement>('.statechart-workspace');
  return workspace?.style.getPropertyValue('--_agent-logic-source-pane-width') ?? '';
}

/** Renders the workspace that `buildWorkspace` builds. */
function renderWorkspace(props: Partial<WorkspaceProps>): RenderResult {
  return render(buildWorkspace(props));
}

/**
 * Lays the workspace out at the given width, with its source pane at 400px, since happy-dom lays nothing out; the
 * pane's right edge is the workspace's.
 */
function stubWorkspaceWidth(widthPx: number): void {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('statechart-workspace')) return new DOMRect(0, 0, widthPx, 600);
    if (this.classList.contains('statechart-workspace__source')) return new DOMRect(widthPx - 400, 0, 400, 600);
    return new DOMRect();
  });
}

/** Stands in for an app's source-pane frame, such as a tour's anchor. */
function SourceFrame({ children }: { children: ReactNode }): ReactElement {
  return (
    <div role="group" aria-label="Source pane frame">
      {children}
    </div>
  );
}
// endregion | Helpers
