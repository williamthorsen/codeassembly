import { Panel } from '@xyflow/react';
import { type ReactElement, useContext } from 'react';

import { InformationIcon } from '../messages/icons.tsx';
import { DetailLevelContext } from './DetailLevelContext.ts';

/** A status in the canvas's corner that asks the reader to zoom in while the detail level hides any text. */
export function ZoomInNotice(): ReactElement {
  const isTextHidden = useContext(DetailLevelContext) !== 'all-text';
  // The status stays mounted while empty, so that a screen reader announces the text when it appears.
  return (
    <Panel position="top-right" className="statechart-canvas__zoom-notice" role="status">
      {isTextHidden && (
        <p className="statechart-canvas__zoom-notice-text">
          <InformationIcon />
          Zoom in to read all text
        </p>
      )}
    </Panel>
  );
}
