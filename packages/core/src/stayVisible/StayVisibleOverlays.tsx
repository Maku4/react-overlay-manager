'use client';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  type CSSProperties,
} from 'react';
import type { OverlayManagerCore } from '../manager/OverlayManagerCore';
import type { MovablePortalTargetRelease } from '../movablePortalTarget';
import { hostStayVisibleContainer } from './container';
import { OverlayHostContext } from './hostContext';

/**
 * Props of {@link StayVisibleOverlays}.
 */
export interface StayVisibleOverlaysProps {
  /**
   * Set to `false` to stop hosting. Inside a managed overlay, `true` still
   * hosts only while that overlay is visible and not closing.
   */
  active?: boolean;
  /**
   * The manager whose stay-visible overlays this element hosts. Inside an
   * overlay rendered by `<OverlayManager>` it defaults to that overlay's
   * manager; elsewhere it is required.
   */
  manager?: OverlayManagerCore<any>;
  className?: string;
  /** Merged over `display: contents`. */
  style?: CSSProperties;
  id?: string;
  [dataAttribute: `data-${string}`]: string | number | boolean | undefined;
}

const DISPLAY_CONTENTS: CSSProperties = { display: 'contents' };

/**
 * Marks where `stayVisibleWhenCovered` overlays render while the element that
 * contains it covers them, such as a modal `<dialog>`. They then paint inside
 * that element's stacking context (and top layer) without remounting, and go
 * back when it stops hosting.
 *
 * It renders a `display: contents` `<div>`. While active, the manager's
 * stay-visible container (the element with
 * {@link STAY_VISIBLE_OVERLAYS_ATTRIBUTE}) is moved into it as its last
 * child. When several are active, the one activated last hosts; when it stops,
 * the previous one that is still in the document hosts again, or the
 * container returns to the manager's default portal target.
 *
 * Inside an overlay rendered by `<OverlayManager>`, it hosts while that
 * overlay is visible and not closing, so hosted overlays leave as soon as the
 * overlay starts its exit or is covered. Elsewhere, pass `manager`; it then
 * hosts while mounted unless `active` is `false`. An overlay rendered in the
 * stay-visible container cannot host it, so this does nothing there.
 *
 * Put it outside any `<form>`: an untyped `<button>` in a hosted overlay
 * would submit that form. Events from hosted overlays also bubble through
 * this element in the DOM and React dispatches them along both React trees,
 * so ancestors shared by `<OverlayManager>` and this element see them twice.
 *
 * @example
 * ```tsx
 * const NotesPanel = defineOverlay<NotesPanelProps, void>(NotesPanelView, {
 *   stayVisibleWhenCovered: true,
 * });
 *
 * function EditDialog() {
 *   return (
 *     <dialog open>
 *       <EditForm />
 *       <StayVisibleOverlays />
 *     </dialog>
 *   );
 * }
 * ```
 */
export function StayVisibleOverlays({
  active,
  manager: managerProp,
  style,
  ...rest
}: StayVisibleOverlaysProps) {
  const host = useContext(OverlayHostContext);
  const manager = managerProp ?? host?.manager ?? null;
  const isActive =
    active !== false &&
    manager !== null &&
    (host === null || (host.visible && !host.isClosing));

  const slotRef = useRef<HTMLDivElement | null>(null);
  const releaseRef = useRef<MovablePortalTargetRelease | null>(null);

  const release = useCallback(() => {
    const current = releaseRef.current;
    releaseRef.current = null;
    current?.();
  }, []);

  // Stable, so React calls it with null only when the element detaches. It
  // returns nothing, which keeps the null call on React 19 as on React 18.
  const setSlot = useCallback(
    (node: HTMLDivElement | null) => {
      if (node === null) release();
      slotRef.current = node;
    },
    [release]
  );

  useLayoutEffect(() => {
    const slot = slotRef.current;
    if (!isActive || !manager || !slot) return;
    release();
    const ownRelease = hostStayVisibleContainer(manager, slot);
    releaseRef.current = ownRelease;
    return () => {
      if (releaseRef.current === ownRelease) release();
    };
  }, [isActive, manager, release]);

  const hasManager = manager !== null;
  useEffect(() => {
    if (process.env.NODE_ENV === 'development' && !hasManager) {
      console.warn(
        '[react-overlay-manager] <StayVisibleOverlays /> is not inside an ' +
          'overlay rendered by <OverlayManager>, so it needs a `manager` ' +
          'prop. It hosts nothing.'
      );
    }
  }, [hasManager]);

  return (
    <div
      {...rest}
      ref={setSlot}
      style={style ? { ...DISPLAY_CONTENTS, ...style } : DISPLAY_CONTENTS}
    />
  );
}
