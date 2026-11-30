'use client';
import { useEffect, useState } from 'react';
import { useOverlayStore } from '../hooks/useOverlayStore';
import {
  getOverlayRenderKey,
  type OverlayManagerCore,
} from '../manager/OverlayManagerCore';
import type {
  OverlayRegistry,
  StackingBehavior,
  ZIndexStrategy,
} from '../types';
import { OverlayItem } from './OverlayItem';
import {
  parkStayVisibleContainer,
  settleStayVisibleContainer,
} from '../stayVisible/container';

const DEFAULT_Z_INDEX_BASE = 100 as const;

/**
 * Props for the OverlayManager component.
 */
export interface OverlayManagerProps<TRegistry extends OverlayRegistry> {
  manager: OverlayManagerCore<TRegistry>;
  zIndexBase?: number;
  /**
   * How container `z-index` values are assigned from `zIndexBase`.
   * - `stack-index`: each container gets `zIndexBase` plus its position in the
   *   stack, so hidden overlays raise the ones above them.
   * - `visible`: each container gets `zIndexBase` plus the number of visible
   *   or closing overlays below it, so the depth of hidden overlays does not
   *   matter. A container's `z-index` can then change while it is open.
   * @default 'stack-index'
   */
  zIndexStrategy?: ZIndexStrategy;
  /**
   * Default exit animation duration in milliseconds for all overlays.
   * - Set to a number to enable the fallback timer.
   * - Set to `null` to disable the fallback timer globally and rely on `onExitComplete`.
   * Can be overridden by the `exitDuration` option in `manager.open()`.
   */
  defaultExitDuration?: number | null;
  /**
   * Global portal target for all overlays. Can be overridden per `open()` call.
   * `stayVisibleWhenCovered` overlays render into the manager's stay-visible
   * container instead, which sits here while no `<StayVisibleOverlays />`
   * hosts it.
   * @default document.body
   */
  portalTarget?: HTMLElement | null;
  /**
   * Defines the global stacking behavior when a new overlay is opened.
   * - `stack`: New overlays are rendered on top, previous ones remain visible.
   * - `hide-previous`: A new overlay hides the nearest overlay below it that
   *   is not closing and was not opened with `stayVisibleWhenCovered`.
   * @default 'hide-previous'
   */
  stackingBehavior?: StackingBehavior;
}

/**
 * Manages the overlay stack and renders active overlays.
 * This component should be placed near the root of your application.
 *
 * @example
 * ```tsx
 * const overlays = createOverlayManager({
 *   confirm: ConfirmDialog,
 * });
 *
 * function App() {
 *   return (
 *     <div>
 *       <YourAppContent />
 *       <OverlayManager manager={overlays} />
 *     </div>
 *   );
 * }
 * ```
 */
export function OverlayManager<TRegistry extends OverlayRegistry>({
  manager,
  zIndexBase = DEFAULT_Z_INDEX_BASE,
  defaultExitDuration,
  portalTarget,
  stackingBehavior,
  zIndexStrategy = 'stack-index',
}: OverlayManagerProps<TRegistry>) {
  // Ensures we only attempt to portal on the client, preventing SSR issues.
  const [isMounted, setIsMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- one extra render after mount is the client-only gate
  useEffect(() => setIsMounted(true), []);

  // Synchronize props with the imperative manager instance.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- the manager is an external store configured from props
    manager.defaultExitDuration = defaultExitDuration;
    if (portalTarget !== undefined) {
      manager.defaultPortalTarget = portalTarget;
    }
    manager.stackingBehavior = stackingBehavior ?? 'hide-previous';
  }, [manager, defaultExitDuration, portalTarget, stackingBehavior]);

  useEffect(() => {
    settleStayVisibleContainer(manager);
    return () => parkStayVisibleContainer(manager);
  }, [manager]);

  const overlayStack = useOverlayStore(manager, (state) => state.overlayStack);
  // With 'visible', a hidden overlay takes no z-index step and a closing one
  // keeps its step until its exit ends. The string keeps the selected value
  // stable between unrelated state changes.
  const zIndexSteps = useOverlayStore(manager, (state) => {
    if (zIndexStrategy !== 'visible') return '';
    let step = 0;
    return state.overlayStack
      .map((id) => {
        const instance = state.instances.get(id);
        const own = step;
        if (instance && (instance.visible || instance.isClosing)) step += 1;
        return own;
      })
      .join(',');
  });
  const steps = zIndexSteps === '' ? null : zIndexSteps.split(',').map(Number);

  if (!isMounted || overlayStack.length === 0) {
    return null;
  }

  return (
    <>
      {overlayStack.map((id, index) => (
        <OverlayItem
          // Changes only when a closing ID is reopened, which remounts it
          key={getOverlayRenderKey(manager, id)}
          id={id}
          manager={manager}
          zIndex={zIndexBase + (steps?.[index] ?? index)}
        />
      ))}
    </>
  );
}
