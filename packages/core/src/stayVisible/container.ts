import {
  createMovablePortalTarget,
  type MovablePortalTarget,
  type MovablePortalTargetRelease,
} from '../movablePortalTarget';

/**
 * Attribute on the manager's stay-visible container, the element that
 * `stayVisibleWhenCovered` overlays render into and that moves into the
 * latest active `<StayVisibleOverlays />`. Match events from those overlays
 * with `target.closest(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)`.
 */
export const STAY_VISIBLE_OVERLAYS_ATTRIBUTE = 'data-stay-visible-overlays';

interface StayVisibleHomeSource {
  readonly defaultPortalTarget: HTMLElement | null;
}

interface PendingMount {
  readonly host: Element;
  release: MovablePortalTargetRelease | null;
}

interface StayVisibleEntry {
  target: MovablePortalTarget | null;
  // Hosts activated before the container exists, oldest first
  pending: PendingMount[];
}

const entries = new WeakMap<object, StayVisibleEntry>();

function getEntry(manager: object): StayVisibleEntry {
  let entry = entries.get(manager);
  if (!entry) {
    entry = { target: null, pending: [] };
    entries.set(manager, entry);
  }
  return entry;
}

/**
 * Returns the manager's stay-visible container, creating it on first use and
 * moving it into the latest host activated before that. Returns `null`
 * without a DOM. Call it outside React render.
 * @internal
 */
export function getStayVisibleContainer(
  manager: StayVisibleHomeSource
): MovablePortalTarget | null {
  const entry = getEntry(manager);
  if (entry.target) {
    if (!entry.target.element?.isConnected) entry.target.settle();
    return entry.target;
  }
  if (typeof document === 'undefined') return null;

  const target = createMovablePortalTarget(() => manager.defaultPortalTarget);
  const { element } = target;
  if (!element) return null;
  element.setAttribute(STAY_VISIBLE_OVERLAYS_ATTRIBUTE, '');
  // No box and no stacking context, so each overlay's z-index still competes
  // with the overlays rendered next to this element.
  element.style.display = 'contents';
  entry.target = target;
  const pending = entry.pending.splice(0);
  for (const mount of pending) {
    mount.release = target.mountIn(mount.host);
  }
  // The latest pending host may have left the document meanwhile
  if (pending.length > 0) target.settle();
  return target;
}

/**
 * Hosts the manager's stay-visible container in `host` (see
 * `MovablePortalTarget.mountIn`) without creating it: a host activated
 * before the container exists receives it when it is created.
 * @internal
 */
export function hostStayVisibleContainer(
  manager: object,
  host: Element
): MovablePortalTargetRelease {
  const entry = getEntry(manager);
  if (entry.target) return entry.target.mountIn(host);
  const mount: PendingMount = { host, release: null };
  entry.pending.push(mount);
  return () => {
    if (mount.release) {
      mount.release();
      return;
    }
    const index = entry.pending.indexOf(mount);
    if (index !== -1) entry.pending.splice(index, 1);
  };
}

/**
 * Moves an existing stay-visible container to its current home when no host
 * holds it, after the manager's default portal target changed.
 * @internal
 */
export function settleStayVisibleContainer(manager: object): void {
  entries.get(manager)?.target?.settle();
}

/**
 * Takes an empty stay-visible container out of the document, so a manager
 * that is no longer rendered leaves nothing behind. The next stay-visible
 * `open()` or `settleStayVisibleContainer` puts it back.
 * @internal
 */
export function parkStayVisibleContainer(manager: object): void {
  const element = entries.get(manager)?.target?.element;
  if (element && element.childNodes.length === 0) element.remove();
}

/**
 * Whether a bubbled event comes from inside a stay-visible container that sits
 * inside `currentTarget`, that is from an overlay hosted by it.
 * @internal
 */
export function comesFromHostedOverlay(
  target: EventTarget | null,
  currentTarget: Element
): boolean {
  const closest = (target as Element | null)?.closest;
  if (typeof closest !== 'function') return false;
  const container = closest.call(
    target as Element,
    `[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`
  );
  return container !== null && currentTarget.contains(container);
}
