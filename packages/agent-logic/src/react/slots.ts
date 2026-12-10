import type { ReactNode } from 'react';

/**
 * The props of the app's button. The component renders a `<button type="button">` that looks like a button at rest
 * and shows the pointer, hover, and focus states; it forwards each ARIA attribute that it receives to the button.
 */
export interface ButtonProps {
  children: ReactNode;
  onClick: () => void;
  'aria-controls'?: string | undefined;
  'aria-describedby'?: string | undefined;
  'aria-expanded'?: boolean | undefined;
  'aria-label'?: string | undefined;
  /**
   * Whether the button is the title of a section, as a disclosure that heads its list is, for which the button takes
   * the heading's text size; otherwise it sits in a line of text or a toolbar, at the app's compact size.
   */
  isHeading?: boolean | undefined;
}

/**
 * The props of the app's in-page link. The component renders a `<button type="button">` that looks like a link and
 * shows the pointer, hover, and focus states; `children` is the name of the element that it selects.
 */
export interface LinkButtonProps {
  children: ReactNode;
  onClick: () => void;
  /** Whether the link stands inside a sentence, for which the link keeps its underline at rest. */
  isInline?: boolean | undefined;
}

/**
 * The props of one of the canvas's zoom controls, which the app renders in its own design system. The component
 * renders a `<button type="button">` whose accessible name is `label`, draws the app's icon for `control`, and shows
 * `label` and `shortcut` in the app's tooltip. While `disabled` is set, it disables the button and takes the app's
 * disabled treatment, without the pointer or the hover state.
 */
export interface ZoomControlProps {
  control: 'fit-view' | 'zoom-in' | 'zoom-out';
  label: string;
  /**
   * The pointer gesture that does the same, such as `Cmd+scroll`; zoom in and zoom out set it, and fit view does
   * not.
   */
  shortcut?: string | undefined;
  disabled: boolean;
  onClick: () => void;
}
