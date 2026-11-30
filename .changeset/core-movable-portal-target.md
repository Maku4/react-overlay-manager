---
'@react-overlay-manager/core': minor
---

Added `createMovablePortalTarget(home?)` (along with the `MovablePortalTarget` and `MovablePortalTargetRelease` types) to move an open overlay's portal container between DOM hosts without remounting the overlay or losing its state.

Pass `target.element` once as `portalTarget` and call `target.mountIn(host)` to move the container to the end of a host element such as a modal dialog (using `moveBefore` when available and allowed, falling back to `appendChild`). `mountIn` returns an idempotent release function; mounts stack so the latest mount wins, and releasing the latest mount restores the most recent still-connected mount or `home` (`document.body` by default). Without a DOM (during SSR), `element` is `null` and `mountIn` is a no-op.
