/**
 * Puts the movable element back where it was. Calling it again does nothing.
 * @internal
 */
export type MovablePortalTargetRelease = () => void;

/**
 * A DOM element that can serve as an overlay's portal target and be moved
 * between hosts without remounting what is rendered into it.
 * @internal
 */
export interface MovablePortalTarget {
  /**
   * The element to render into. It is the same node for the lifetime of the
   * target. It is `null` only when the target was created without a DOM (no
   * `home` and no global `document`, as during server rendering); `mountIn`
   * then does nothing.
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
   * A `host` that is `element` itself or inside it is rejected: nothing moves,
   * the stack is unchanged and the returned release does nothing.
   *
   * Uses `moveBefore` when the browser supports it and the move is allowed,
   * which keeps focus and iframe state; otherwise uses `appendChild` and
   * focuses again the element inside `element` that had focus before the
   * move. Either way, React keeps the state of everything rendered into
   * `element`.
   *
   * A late release is safe: it does not throw when `host` or `home` is
   * detached.
   */
  mountIn(host: Element): MovablePortalTargetRelease;
  /**
   * Moves `element` to the latest active mount whose host is still in a
   * document, or to `home` when there is none. Use it after `home` changed.
   */
  settle(): void;
}

type MoveBefore = (node: Node, child: Node | null) => void;

function focusedInside(element: HTMLElement): HTMLElement | null {
  const active = element.ownerDocument.activeElement;
  return active && active !== element && element.contains(active)
    ? (active as HTMLElement)
    : null;
}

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
  const focused = focusedInside(element);
  parent.appendChild(element);
  if (
    focused &&
    element.contains(focused) &&
    focused.ownerDocument.activeElement !== focused &&
    typeof focused.focus === 'function'
  ) {
    focused.focus({ preventScroll: true });
  }
}

/**
 * Creates a {@link MovablePortalTarget}: a `div` attached to `home` that
 * overlays render into and that later moves into another element.
 *
 * Without a DOM (server rendering) the target's `element` is `null`. The
 * element is created by the document of the first `home`, so a `home` in
 * another document (for example an iframe) works.
 *
 * @param home Where the element lives when no mount is active, or a function
 * returning it, read on each return. Defaults to the `body` of the document
 * the target was created in.
 * @internal
 */
export function createMovablePortalTarget(
  home?: Element | (() => Element | null | undefined)
): MovablePortalTarget {
  const readHome = typeof home === 'function' ? home : () => home;
  const initialHome = readHome() ?? undefined;
  const ownerDocument: Document | undefined =
    initialHome?.ownerDocument ??
    (typeof document === 'undefined' ? undefined : document);

  if (!ownerDocument) {
    return { element: null, mountIn: () => () => {}, settle: () => {} };
  }

  const element = ownerDocument.createElement('div');
  const mounts: { host: Element }[] = [];
  // Not element.ownerDocument: a mount in another document adopts the element.
  const getHome = (): Element | null => readHome() ?? ownerDocument.body;

  const settle = () => {
    for (let i = mounts.length - 1; i >= 0; i -= 1) {
      const { host } = mounts[i];
      if (host.isConnected && !element.contains(host)) {
        moveToEnd(host, element);
        return;
      }
    }
    const target = getHome();
    if (target && target !== element && !element.contains(target)) {
      moveToEnd(target, element);
    }
  };

  const firstHome = getHome();
  if (firstHome) firstHome.appendChild(element);

  return {
    element,
    settle,
    mountIn(host) {
      if (element.contains(host)) return () => {};
      const mount = { host };
      mounts.push(mount);
      try {
        // A host outside the document must not take the element from a
        // connected one.
        settle();
      } catch (error) {
        mounts.splice(mounts.indexOf(mount), 1);
        throw error;
      }

      return () => {
        const index = mounts.indexOf(mount);
        if (index === -1) return;
        const wasLatest = index === mounts.length - 1;
        mounts.splice(index, 1);
        if (wasLatest) settle();
      };
    },
  };
}
