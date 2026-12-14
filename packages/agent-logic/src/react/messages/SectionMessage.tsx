import { type ReactElement, type ReactNode, useId } from 'react';

import { WarningIcon } from './icons.tsx';

export interface SectionMessageProps {
  /** The heading; a node rather than text so that it can hold a control, such as a disclosure. */
  title: ReactNode;
  children?: ReactNode;
}

/** A section tinted as a warning, with the warning icon beside a heading and its body. */
export function SectionMessage({ title, children }: SectionMessageProps): ReactElement {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="statechart-messages__section statechart-messages__section--warning">
      <WarningIcon />
      <div className="statechart-messages__section-body">
        <h2 id={titleId} className="statechart-messages__section-title">
          {title}
        </h2>
        {children}
      </div>
    </section>
  );
}
