# @react-overlay-manager/core

## 0.7.0

### Minor Changes

- 2cdbc37: Added component-level `open()` defaults on `defineOverlay()` and `<StayVisibleOverlays />` for hosting `stayVisibleWhenCovered` overlays inside covering modal dialogs without remounting them.

  - **`defineOverlay(component, defaults?)`** now accepts an optional `OverlayDefaultOptions` object with any manager `open()` option except `id` (`exitDuration`, `portalTarget`, `stackingBehavior`, `stayVisibleWhenCovered`, `containerPointerEvents`). Precedence is `open()` > `defineOverlay()` > manager defaults (`undefined` counts as omitted; `null` and `false` are values). Defaults apply whether the component is opened by registry key or directly, and are keyed by the component returned from `defineOverlay()`.
  - **`<StayVisibleOverlays />`** (with `StayVisibleOverlaysProps`) moves the manager's stay-visible container into a host overlay while it is active, so `stayVisibleWhenCovered: true` overlays paint inside the host's stacking context without remounting and with focus preserved (`moveBefore` where available, otherwise restored after `appendChild`). Inside a managed overlay it uses that overlay's manager and hosts only while the host is visible and not closing; outside a managed overlay, pass `manager` and optionally `active`. Several hosts may render it: the latest activated wins, and release falls back to the previous connected host or the manager's default portal target. Nothing is created on the server; the container is created lazily on the client on the first stay-visible `open()`.
  - **`STAY_VISIBLE_OVERLAYS_ATTRIBUTE`** (`'data-stay-visible-overlays'`) is exported so apps can recognize events coming from hosted overlays (for example via ``target.closest(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)``).

  **Behaviour change from 0.6.0:** `stayVisibleWhenCovered: true` now defaults `containerPointerEvents` to `'none'` (previously `'auto'`) and renders the overlay into the manager's stay-visible container unless an explicit `portalTarget` (including `null`) is given. If your app used `stayVisibleWhenCovered: true` without setting `containerPointerEvents`, set `pointer-events: auto` on the overlay's interactive elements so clicks continue to work, or pass `containerPointerEvents: 'auto'` to keep the previous blocking container. Pass an explicit `portalTarget` to opt out of the stay-visible container.

## 0.6.0

### Minor Changes

- a4c8362: Added two `open()` options for non-modal overlays:

  - `stayVisibleWhenCovered: true` keeps an overlay visible when a later overlay opens with `'hide-previous'`. The later overlay hides the nearest overlay below it that is not closing and was not opened with `stayVisibleWhenCovered`, or nothing. The overlay's own `stackingBehavior` still decides what it hides when it opens, and `hide()`, `close()`, `closeAll()` and DevTools actions still apply. Before, keeping a floating panel visible under `'hide-previous'` required either setting `stackingBehavior="stack"` on `<OverlayManager>` or passing `stackingBehavior: 'stack'` on every later `open()` call.
  - `containerPointerEvents: 'none'` lets clicks pass through the full-viewport container the manager renders around a visible overlay. Set `pointer-events: auto` on the overlay's own interactive element. The default `'auto'` keeps the existing behavior, and hidden or closing containers ignore the pointer either way.

  Both values are exposed on `OverlayInstance`, and the `ContainerPointerEvents` type is exported. `stayVisibleWhenCovered` and `containerPointerEvents` are now reserved option names, so component props with those names are no longer passed to the component.

  Migration:

  - Rename any overlay component prop named `stayVisibleWhenCovered` or `containerPointerEvents`. Calls still type-check when types match, but the value no longer reaches the component.
  - Add `stayVisibleWhenCovered` and `containerPointerEvents` to hand-written `OverlayInstance` objects, such as typed test fixtures and mocks.

- a4c8362: Added a `zIndexStrategy` prop to `<OverlayManager>` (and exported the `ZIndexStrategy` type) to control how container `z-index` values are assigned from `zIndexBase`:

  - `'stack-index'` (default, unchanged from 0.5): each container gets `zIndexBase` plus its position in the stack. Hidden overlays count, so a deep chain of hidden overlays raises the visible one.
  - `'visible'`: each container gets `zIndexBase` plus the number of visible or closing overlays below it in the stack. Hidden overlays take no step, a closing overlay keeps its step until its exit finishes, and a container's `z-index` can change while it is open when an overlay below it is hidden, shown or removed. With the default `'hide-previous'`, the single visible overlay sits at `zIndexBase` when no visible or closing overlay is below it (closing a hidden overlay with a delayed exit temporarily raises the ones above it until it is removed).

  Use `'visible'` when your app has fixed layers just above `zIndexBase` (such as a confirm dialog or toast layer) and overlays must stay below them however many hidden overlays are in the stack, which is typical with `stayVisibleWhenCovered`. Note that with `'visible'`, a just-covered overlay and the overlay that covered it get the same `z-index` when no visible or closing overlay sits between them in the stack. In one portal target, DOM order still draws the new one on top; across different portal targets in the same stacking context where the new overlay's target comes earlier in the DOM, the covered overlay draws above the new one while it plays a hide animation, so use `'stack-index'`, one portal target, or no hide animation in that setup. (If a portal target sits inside a parent with its own stacking context, that parent's `z-index` decides paint order under either strategy.)

### Patch Changes

- a4c8362: Closing an overlay now shows the overlay it hid with `'hide-previous'`, not whatever non-closing overlay happens to be on top of the stack. Before, some close orders left an overlay hidden for good (for example, opening A and B with `'hide-previous'` and C with `'stack'`, then closing B and C left A hidden), and closing an overlay could show one that had been hidden with `hide()`.

  The manager now remembers which overlay each `'hide-previous'` open hid (`'stack'` hides nothing). Closing an overlay shows the one it hid unless that overlay is closing, was hidden with `hide()` or is still hidden by another open overlay. When an overlay closes while a newer overlay hides it, the newer overlay takes over and keeps the lower one hidden until it closes too. A new `'hide-previous'` overlay no longer picks a closing overlay as the one to hide, so the overlay below it is hidden as expected.

  `show()` and `hide()` now do nothing on a closing overlay. Before, `show()` made it visible again and both cleared `isClosing`, which could prevent the overlay from being removed after its exit animation.

  `closeAll()` now closes the overlays present at the call from the bottom up and does not show covered overlays on the way, unless a listener closes or shows another overlay during the call.

  `onExitComplete()` now does nothing until the overlay is closing. Before, an animation library that also reports the exit of a merely hidden overlay, such as Framer Motion's `AnimatePresence`, could remove a covered overlay and leave its promise pending.

  After an open or close, the manager skips its own follow-up `HIDE` or `SHOW` event for an overlay when a listener for the preceding event already changed that overlay's visibility, closed it or replaced it, so hiding and showing it does not duplicate `SHOW` and calling `update()` alone does not suppress it. The overlay restored by a close is still reported with `SHOW` even if a listener removed or reopened the closed ID, as long as the restored overlay is still the same instance, is not closing and its visibility was not changed again by a listener (for example, reopening the closed ID with `'hide-previous'` covers it again and suppresses `SHOW`). Listeners still run synchronously in subscription order, so an earlier listener can change the manager's state before a later listener receives the same event.

## 0.5.0

### Minor Changes

- 8bab65c: `open()` result types now include `undefined`. An overlay that closes without a result, through `close()`, `closeAll()` or the DevTools Close button, already resolved its promise with `undefined`, but the types did not show it. This applies to registry keys, components passed directly, lazy components, the shared `overlays` manager and the injected `manager.open()`. `OverlayResult` includes `undefined` in the same way. `void` and `unknown` results stay unchanged, and a `never` result becomes `undefined`. Runtime behavior is unchanged.

  This can break compilation where a result is used without a check. Add `| undefined` to annotations such as `PromiseWithId<boolean>` and `.then()` callback parameters, and handle `undefined` before using the value. See "Upgrading from 0.4" in the README.

### Patch Changes

- 387a42f: The README links to an agent skill for coding agents that build overlays with this package, with the command to install it.
- 6ad08ce: Opening an overlay with the ID of one that is still closing now creates a fresh instance with a new promise. Previously it returned the already resolved promise, and the old exit timer or callbacks could remove or close the reopened overlay. Reopening a hidden overlay still returns its original promise.

  `OverlayManager` now remounts the overlay component when a closing ID is reopened, so its state and mount effects start fresh. A hidden overlay that is shown again keeps its state.

  Closing an overlay no longer removes a new overlay that a `subscribe` listener opened under the same ID while handling the close.

  An explicit empty-string `id` now follows the same rules as any other ID: opening it twice throws `OverlayAlreadyOpenError`, and reopening it while hidden shows the existing overlay.

  Generated IDs now skip values already taken by an overlay opened with an explicit `id`, instead of replacing it.

  Registry keys that are symbols, `0` or `''` now work with `open` and `getInstancesByKey`. Symbol keys used to be treated as components, and `0` or `''` keys were dropped from the instance.

- e87a319: The exported `version` now matches the published package version. It was stuck at `0.1.0`.
- a3cc692: CommonJS consumers now get CommonJS type declarations (`.d.cts`) through `exports`. Before, `require` resolved to ESM types.

  Each module is now built to its own file, so the published code keeps `'use client'` on `OverlayManager`, `OverlayItem` and `useOverlayStore`. The build used to drop it. Manager APIs such as `createOverlayManager` stay free of the directive and can still be imported from server code.

  DevTools now declares `exports` and `sideEffects: false`, so production builds leave out the DevTools UI. It accepts any compatible `@react-overlay-manager/core` version (`^`) instead of one exact version, and no longer ships type test files or source maps.

## 0.4.1

### Patch Changes

- Patch release to pick up the React 19.2.1 security update and related dependency bumps.

## 0.4.0

### Minor Changes

- Add manager.as<T>() for typed nested overlays

## 0.3.1

### Patch Changes

- docs update

## 0.3.0

### Minor Changes

- correctly reveal nearest nonclosing overlay when closing topmost overlay

## 0.2.2

### Patch Changes

- e302014: Bind public instance methods on `OverlayManagerCore` to preserve `this` when methods are destructured or passed as callbacks. Fixes runtime error when calling `open` with lost context (undefined `_createAndAddInstance`).

## 0.2.1

### Patch Changes

- chore: optimize unpacked size

## 0.2.0

### Minor Changes

- remove immer, optimize bundle size

## 0.1.1

### Patch Changes

- 92c6a42: add more tests, update documentation

## 0.1.0

### Patch Changes

- Initial release of version 0.1.0
