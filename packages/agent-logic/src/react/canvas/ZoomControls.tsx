import { type FitViewOptions, Panel, useOptionsStore, useReactFlow, useViewportStore } from '@xyflow/react';
import { type ComponentType, type ReactElement, useMemo } from 'react';

import type { StateFlowNode, TransitionFlowEdge } from '../../layout/to-flow-elements.ts';
import type { ZoomControlProps } from '../slots.ts';
import { buildZoomControlLabels } from './zoom-control-labels.ts';

/** Renders the app's zoom controls in the corner that React Flow's controls take, with their actions and limits. */
export function ZoomControls({
  ZoomControl,
  fitViewOptions,
  onFitView,
  onZoom,
}: {
  ZoomControl: ComponentType<ZoomControlProps>;
  fitViewOptions: FitViewOptions<StateFlowNode>;
  onFitView: () => void;
  onZoom: () => void;
}): ReactElement {
  const { fitView, zoomIn, zoomOut } = useReactFlow<StateFlowNode, TransitionFlowEdge>();
  const minZoom = useOptionsStore((state) => state.minZoom);
  const maxZoom = useOptionsStore((state) => state.maxZoom);
  // Select the limits rather than the zoom, so that a pan does not render the controls.
  const isMinZoom = useViewportStore((state) => state.transform[2] <= minZoom);
  const isMaxZoom = useViewportStore((state) => state.transform[2] >= maxZoom);
  const labels = useMemo(() => buildZoomControlLabels(), []);

  return (
    <Panel position="bottom-left" className="statechart-canvas__zoom-controls">
      <ZoomControl
        control="zoom-in"
        {...labels['zoom-in']}
        disabled={isMaxZoom}
        onClick={() => {
          void zoomIn();
          onZoom();
        }}
      />
      <ZoomControl
        control="zoom-out"
        {...labels['zoom-out']}
        disabled={isMinZoom}
        onClick={() => {
          void zoomOut();
          onZoom();
        }}
      />
      <ZoomControl
        control="fit-view"
        {...labels['fit-view']}
        disabled={false}
        onClick={() => {
          void fitView(fitViewOptions);
          onFitView();
        }}
      />
    </Panel>
  );
}
