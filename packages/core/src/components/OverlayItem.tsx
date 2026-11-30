'use client';
import {
  createElement,
  CSSProperties,
  useMemo,
  memo,
  type SyntheticEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { useOverlayStore } from '../hooks/useOverlayStore';
import type { OverlayManagerCore } from '../manager/OverlayManagerCore';
import { comesFromHostedOverlay } from '../stayVisible/container';
import {
  OverlayHostContext,
  type OverlayHostState,
} from '../stayVisible/hostContext';
import type { OverlayId, OverlayRegistry } from '../types';

function OverlayItemComponent<TRegistry extends OverlayRegistry>({
  id,
  manager,
  zIndex,
}: {
  id: OverlayId;
  manager: OverlayManagerCore<TRegistry>;
  zIndex: number;
}) {
  const instance = useOverlayStore(manager, (state) => state.instances.get(id));

  const overlayContent = useMemo(() => {
    if (!instance) {
      return null;
    }
    const {
      visible,
      component: Component,
      props,
      hide,
      close,
      onExitComplete,
    } = instance;

    const componentProps = {
      ...props,
      id,
      visible,
      hide,
      close,
      onExitComplete,
    };
    return createElement(Component, componentProps);
  }, [instance, id]);

  const visible = instance?.visible ?? false;
  const isClosing = instance?.isClosing ?? false;
  const hostState = useMemo<OverlayHostState>(
    () => ({ manager, visible, isClosing }),
    [manager, visible, isClosing]
  );

  if (!instance || !instance.portalTarget) {
    return null;
  }

  const { onExitComplete, containerPointerEvents } = instance;

  // React also dispatches an event from a hosted stay-visible overlay along
  // the host's tree, so such events must not end this overlay's exit.
  const handleExitEnd = (event: SyntheticEvent<HTMLDivElement>) => {
    if (!visible && isClosing) {
      if (comesFromHostedOverlay(event.target, event.currentTarget)) return;
      onExitComplete();
    }
  };

  const containerStyle: CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    width: '100%',
    height: '100%',
    zIndex: zIndex,
    pointerEvents: visible ? containerPointerEvents : 'none',
  };

  const overlayElement = (
    <div
      style={containerStyle}
      aria-hidden={!visible}
      onTransitionEnd={handleExitEnd}
      onAnimationEnd={handleExitEnd}
    >
      <OverlayHostContext.Provider value={hostState}>
        {overlayContent}
      </OverlayHostContext.Provider>
    </div>
  );

  return createPortal(overlayElement, instance.portalTarget, id);
}

export const OverlayItem = memo(
  OverlayItemComponent
) as typeof OverlayItemComponent;
