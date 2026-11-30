/**
 * Puts the movable element back where it was. Calling it again does nothing.
 */
export type MovablePortalTargetRelease = () => void;

/**
 * A DOM element that can serve as an overlay's `portalTarget` and be moved
 * between hosts without remounting what is rendered into it.
 */
export interface MovablePortalTarget {
  /**
   * The element to pass as `portalTarget`. It is the same node for the
   * lifetime of the target. It is `null` only when the target was created
   * without a DOM (no `home` and no global `document`, as during server
   * rendering); `mountIn` then does nothing.
   */
  readonly element: HTMLElement | null;
  /**
   * Moves `element` into `host` as its last child and returns a function that
   * releases this mount.
   *
   * Mounts stack: the latest mount wins. Releasing a mount that is no longer
   * the latest only forgets it and leaves `element` where it is. Releasing the
   * latest mount moves `element` to the most recent mount that is still
   * active and whose host is still in a document, or back to `home`.
   *
   * Uses `moveBefore` when the browser supports it and the move is allowed,
   * which keeps focus and iframe state; otherwise uses `appendChild`. Either
   * way, React keeps the state of everything rendered into `element`.
   *
   * Release before `host` leaves the document when you can, for example from
   * a ref callback or a layout effect keyed on the host element. A late
   * release is safe: it does not throw when `host` or `home` is detached.
   *
   * Nodes that React later inserts into `host` after the last child are placed
   * after `element`.
   */
  mountIn(host: Element): MovablePortalTargetRelease;
}

type MoveBefore = (node: Node, child: Node | null) => void;

function moveToEnd(parent: Element, element: HTMLElement): void {
  if (element.parentNode === parent && element.nextSibling === null) return;
  const moveBefore = (parent as Element & { moveBefore?: MoveBefore })
    .moveBefore;
  if (typeof moveBefore === 'function') {
    try {
      moveBefore.call(parent, element, null);
      return;
    } catch {
      // Not allowed for this move (for example a detached node or another
      // document); appendChild still moves it.
    }
  }
  parent.appendChild(element);
}

/**
 * Creates a {@link MovablePortalTarget}: a `div` attached to `home` that you
 * pass as an overlay's `portalTarget` and later move into another element.
 *
 * Use it when an open overlay has to become a DOM descendant of a later
 * element, such as a modal dialog, to paint inside that element's stacking
 * context, without changing its `portalTarget` (which would remount it and
 * lose its state).
 *
 * Without a DOM (server rendering) the target's `element` is `null`, so a
 * module-scope call is safe; the browser bundle creates its own element.
 * The element is created by `home`'s document, so a `home` in another
 * document (for example an iframe) works.
 *
 * @param home Where the element lives when no mount is active.
 * Defaults to the `body` of the document the target was created in, read on
 * each return.
 *
 * @example
 * ```tsx
 * const floatingTarget = createMovablePortalTarget();
 *
 * overlays.open('notes', {
 *   portalTarget: floatingTarget.element,
 *   stayVisibleWhenCovered: true,
 * });
 *
 * // In the component that renders a modal <dialog>:
 * useLayoutEffect(() => {
 *   if (!dialog) return;
 *   return floatingTarget.mountIn(dialog);
 * }, [dialog]);
 * ```
 */
export function createMovablePortalTarget(home?: Element): MovablePortalTarget {
  const ownerDocument: Document | undefined =
    home?.ownerDocument ??
    (typeof document === 'undefined' ? undefined : document);

  if (!ownerDocument) {
    return { element: null, mountIn: () => () => {} };
  }

  const element = ownerDocument.createElement('div');
  const mounts: { host: Element }[] = [];
  // Not element.ownerDocument: a mount in another document adopts the element.
  const getHome = (): Element | null => home ?? ownerDocument.body;

  const initialHome = getHome();
  if (initialHome) initialHome.appendChild(element);

  return {
    element,
    mountIn(host) {
      moveToEnd(host, element);
      const mount = { host };
      mounts.push(mount);

      return () => {
        const index = mounts.indexOf(mount);
        if (index === -1) return;
        const wasLatest = index === mounts.length - 1;
        mounts.splice(index, 1);
        if (!wasLatest) return;

        for (let i = mounts.length - 1; i >= 0; i -= 1) {
          if (mounts[i].host.isConnected) {
            moveToEnd(mounts[i].host, element);
            return;
          }
        }
        const target = getHome();
        if (target) moveToEnd(target, element);
      };
    },
  };
}
