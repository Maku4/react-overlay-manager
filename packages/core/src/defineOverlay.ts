import React from 'react';
import { setOverlayDefaults } from './overlayDefaults';
import type {
  OverlayComponent,
  InjectedOverlayProps,
  OverlayDefaultOptions,
} from './types';

/**
 * Helper function to define overlay components with proper typing.
 * This ensures that the component receives the correct injected props
 * and returns the proper OverlayComponent type.
 *
 * @param component The overlay component.
 * @param defaults Default `open()` options for this component, such as
 * `stayVisibleWhenCovered` or `exitDuration`. They apply whether the
 * component is opened by its registry key or directly. Options passed to
 * `open()` win over them, and they win over the manager's defaults. An option
 * set to `undefined` counts as omitted; `null` and `false` are values.
 *
 * @example
 * ```tsx
 * export interface MyDialogProps {
 *   title: string;
 *   message: string;
 * }
 *
 * export const MyDialog = defineOverlay<MyDialogProps, boolean>(
 *   ({ title, message, visible, close, onExitComplete }) => {
 *     // Component implementation
 *     return <div>...</div>;
 *   }
 * );
 *
 * // A floating panel that stays visible above later dialogs
 * export const NotesPanel = defineOverlay<NotesPanelProps, void>(NotesPanelView, {
 *   stayVisibleWhenCovered: true,
 * });
 * ```
 */
export function defineOverlay<TProps = object, TResult = void>(
  component: (
    props: TProps & InjectedOverlayProps<TResult>
  ) => React.JSX.Element,
  defaults?: OverlayDefaultOptions
): OverlayComponent<TProps, TResult> {
  const wrappedComponent = component as OverlayComponent<TProps, TResult>;

  if (process.env.NODE_ENV === 'development') {
    const originalName = component.name || 'AnonymousOverlay';
    Object.defineProperty(wrappedComponent, 'displayName', {
      value: `defineOverlay(${originalName})`,
      writable: false,
    });
  }

  if (defaults !== undefined) {
    setOverlayDefaults(wrappedComponent, defaults);
  }

  return wrappedComponent;
}
