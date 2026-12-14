import {
  type ComponentType,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { ConfigDescription, ElementDescription } from '../../layout/describe-config.ts';
import type { AgentLogicConfig, Span } from '../../schema/agent-logic-schema.ts';
import { buildPromptSegments } from '../../source/prompt-segments.ts';
import type { ChartMark } from '../canvas/list-chart-marks.ts';
import { StatechartCanvas, type StatechartCanvasProps } from '../canvas/StatechartCanvas.tsx';
import type { ChartLayout } from '../hooks/useChartLayout.ts';
import { Inspector } from '../inspector/Inspector.tsx';
import type { ButtonProps, LinkButtonProps, ZoomControlProps } from '../slots.ts';
import { PromptPane } from './PromptPane.tsx';
import { SourceLine } from './SourceLine.tsx';
import { SourcePaneSeparator } from './SourcePaneSeparator.tsx';
import { useSourcePaneLayout } from './useSourcePaneLayout.ts';

export interface WorkspaceProps {
  config: AgentLogicConfig;
  description: ConfigDescription;
  /** The chart's layout: its elements, why it failed, or `undefined` while it runs. */
  layout: ChartLayout | undefined;
  selectedPath: string | undefined;
  /**
   * The passages that the prompt marks apart from the selection, such as an unconverted passage or a finding's
   * quotes.
   */
  shownPassages: Span[];
  onSelect: (path: string | undefined) => void;
  renderKey: (marks: ReadonlySet<ChartMark>) => ReactNode;
  /** The messages panel, docked at the canvas's bottom edge. */
  messages?: ReactNode;
  /** The app's button, which renders the toggle that collapses and expands the source pane. */
  Button: ComponentType<ButtonProps>;
  /** The app's in-page link, which the inspector renders for each state and transition that it names. */
  LinkButton: ComponentType<LinkButtonProps>;
  /** The canvas to render, `StatechartCanvas` unless a test replaces it. */
  Canvas?: ComponentType<StatechartCanvasProps> | undefined;
  /**
   * A frame around the source pane, such as a tour's anchor. It renders its children within one block element, which
   * the workspace sizes to the pane.
   */
  SourcePaneFrame?: ComponentType<{ children: ReactNode }> | undefined;
  /**
   * A frame around the prompt, such as a tour's anchor. It renders its children within one block element, which the
   * workspace sizes to the prompt.
   */
  PromptFrame?: ComponentType<{ children: ReactNode }> | undefined;
  /** The app's zoom control, which the canvas renders for each of its zoom controls. */
  ZoomControl?: ComponentType<ZoomControlProps> | undefined;
  /**
   * The source pane's width in CSS pixels, which controls it while it is defined; the workspace clamps it to the
   * pane's limits. Without it, the workspace holds the width itself, starting at the stylesheet's default.
   */
  sourcePaneWidthPx?: number | undefined;
  /** Receives each width, clamped to the pane's limits, to which the reader resizes the source pane. */
  onSourcePaneWidthPxChange?: ((widthPx: number) => void) | undefined;
  /** Whether the source pane is collapsed, which controls it while it is defined; it starts expanded otherwise. */
  isSourcePaneCollapsed?: boolean | undefined;
  /** Receives each collapsed state that the reader gives the source pane. */
  onSourcePaneCollapsedChange?: ((isCollapsed: boolean) => void) | undefined;
}

/**
 * The canvas above the messages panel, beside the source pane, which holds the inspector above the prompt, joined by
 * the source line. The reader resizes the pane at the edge that it shares with the canvas and collapses it through a
 * toggle at its top. It fills the height that its flex parent leaves, and the app sets its outer spacing.
 */
export function Workspace({
  config,
  description,
  layout,
  selectedPath,
  shownPassages,
  onSelect,
  renderKey,
  messages,
  Button,
  LinkButton,
  Canvas = StatechartCanvas,
  SourcePaneFrame = UnframedRegion,
  PromptFrame = UnframedRegion,
  ZoomControl,
  sourcePaneWidthPx,
  onSourcePaneWidthPxChange,
  isSourcePaneCollapsed,
  onSourcePaneCollapsedChange,
}: WorkspaceProps): ReactElement {
  const workspaceRef = useRef<HTMLDivElement>(null);
  const paneRef = useRef<HTMLDivElement>(null);
  const redrawLineRef = useRef<(() => void) | undefined>(undefined);
  const idBase = useId();
  const paneId = `${idBase}-pane`;
  const contentId = `${idBase}-content`;
  const headerRef = useRef<HTMLDivElement>(null);
  const [isResizing, setIsResizing] = useState(false);
  const pane = useSourcePaneLayout({
    widthPx: sourcePaneWidthPx,
    onWidthPxChange: onSourcePaneWidthPxChange,
    isCollapsed: isSourcePaneCollapsed,
    onCollapsedChange: onSourcePaneCollapsedChange,
    workspaceRef,
    paneRef,
  });
  const segments = useMemo(
    () => buildPromptSegments(config.meta.prompt, description, config.meta.unconverted, shownPassages),
    [config, description, shownPassages],
  );
  const selectedElement = findElement(description, selectedPath);
  // Redraw the line directly, because a pan or zoom calls this on every frame.
  const handleViewportChange = useCallback(() => {
    redrawLineRef.current?.();
  }, []);
  // Redraw the line when the pane changes, because the workspace keeps its size, which the line observes.
  useEffect(() => {
    redrawLineRef.current?.();
  }, [pane.widthPx, pane.isCollapsed]);

  return (
    <div
      ref={workspaceRef}
      className={buildWorkspaceClassName(pane.isCollapsed, isResizing)}
      style={buildWorkspaceStyle(pane.widthPx)}
    >
      <div className="statechart-workspace__chart">
        <div className="statechart-workspace__canvas">
          {layout !== undefined && 'error' in layout ? (
            <p className="statechart-workspace__error">The layout failed ({layout.error}).</p>
          ) : undefined}
          {layout !== undefined && 'elements' in layout ? (
            <Canvas
              key={layout.key}
              elements={layout.elements}
              selectedPath={selectedPath}
              onSelect={onSelect}
              onViewportChange={handleViewportChange}
              renderKey={renderKey}
              ZoomControl={ZoomControl}
            />
          ) : undefined}
        </div>
        {messages}
      </div>
      <div ref={paneRef} id={paneId} className="statechart-workspace__source">
        {pane.isCollapsed ? undefined : (
          <SourcePaneSeparator
            paneId={paneId}
            paneRef={paneRef}
            widthPx={pane.renderedWidthPx}
            minWidthPx={pane.minWidthPx}
            maxWidthPx={pane.maxWidthPx}
            workspaceWidthPx={pane.workspaceWidthPx}
            onResize={pane.resize}
            onCollapse={() => {
              pane.setCollapsed(true);
              // The separator leaves with the expanded pane; focus the toggle, which stays in place.
              headerRef.current?.querySelector('button')?.focus();
            }}
            onDraggingChange={setIsResizing}
          />
        )}
        <div ref={headerRef} className="statechart-workspace__source-header">
          <Button
            aria-label="Source pane"
            aria-expanded={!pane.isCollapsed}
            aria-controls={contentId}
            onClick={() => pane.setCollapsed(!pane.isCollapsed)}
          >
            <PaneToggleIcon isCollapsed={pane.isCollapsed} />
          </Button>
        </div>
        <div id={contentId} className="statechart-workspace__source-content" hidden={pane.isCollapsed}>
          <SourcePaneFrame>
            <div className="statechart-workspace__source-body">
              <Inspector
                element={selectedElement}
                description={description}
                onSelect={onSelect}
                LinkButton={LinkButton}
              />
              {/* The pane fills its parent's height, so its parent takes the height that the inspector leaves. */}
              <div className="statechart-workspace__prompt">
                <PromptFrame>
                  <PromptPane
                    segments={segments}
                    selected={selectedElement}
                    shownPassages={shownPassages}
                    onSelect={onSelect}
                  />
                </PromptFrame>
              </div>
            </div>
          </SourcePaneFrame>
        </div>
      </div>
      <SourceLine containerRef={workspaceRef} selectedPath={selectedPath} redrawRef={redrawLineRef} />
    </div>
  );
}

// region | Helpers
/** Returns the workspace's class names, which mark a collapsed source pane and a resize in progress. */
function buildWorkspaceClassName(isPaneCollapsed: boolean, isResizing: boolean): string {
  return [
    'statechart-workspace',
    isPaneCollapsed ? 'statechart-workspace--source-collapsed' : undefined,
    isResizing ? 'statechart-workspace--resizing' : undefined,
  ]
    .filter((name) => name !== undefined)
    .join(' ');
}

/** Returns the workspace's style, which sets the source pane's width once it has one. */
function buildWorkspaceStyle(paneWidthPx: number | undefined): CSSProperties | undefined {
  if (paneWidthPx === undefined) return undefined;
  const style: CSSProperties & Record<'--_agent-logic-source-pane-width', string> = {
    '--_agent-logic-source-pane-width': `${paneWidthPx}px`,
  };
  return style;
}

/** Returns the described state, transition, or ambient instruction at a path. */
function findElement(description: ConfigDescription, path: string | undefined): ElementDescription | undefined {
  if (path === undefined) return undefined;
  return [...description.states, ...description.transitions, ...description.ambient].find(
    (element) => element.path === path,
  );
}

/** The toggle's glyph: a chevron that points toward the pane's edge while it is expanded and away from it otherwise. */
function PaneToggleIcon({ isCollapsed }: { isCollapsed: boolean }): ReactElement {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
      className="statechart-workspace__toggle-icon"
    >
      <path d={isCollapsed ? 'M10 3.5L5.5 8 10 12.5' : 'M6 3.5L10.5 8 6 12.5'} />
    </svg>
  );
}

/** Renders a region's children without a frame. */
function UnframedRegion({ children }: { children: ReactNode }): ReactElement {
  return <>{children}</>;
}
// endregion | Helpers
