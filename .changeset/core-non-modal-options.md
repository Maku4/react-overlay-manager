---
'@react-overlay-manager/core': minor
---

Added two `open()` options for non-modal overlays:

- `stayVisibleWhenCovered: true` keeps an overlay visible when a later overlay opens with `'hide-previous'`. The later overlay hides the nearest overlay below it that is not closing and was not opened with `stayVisibleWhenCovered`, or nothing. The overlay's own `stackingBehavior` still decides what it hides when it opens, and `hide()`, `close()`, `closeAll()` and DevTools actions still apply. Before, keeping a floating panel visible under `'hide-previous'` required either setting `stackingBehavior="stack"` on `<OverlayManager>` or passing `stackingBehavior: 'stack'` on every later `open()` call.
- `containerPointerEvents: 'none'` lets clicks pass through the full-viewport container the manager renders around a visible overlay. Set `pointer-events: auto` on the overlay's own interactive element. The default `'auto'` keeps the existing behavior, and hidden or closing containers ignore the pointer either way.

Both values are exposed on `OverlayInstance`, and the `ContainerPointerEvents` type is exported. `stayVisibleWhenCovered` and `containerPointerEvents` are now reserved option names, so component props with those names are no longer passed to the component.

Migration:

- Rename any overlay component prop named `stayVisibleWhenCovered` or `containerPointerEvents`. Calls still type-check when types match, but the value no longer reaches the component.
- Add `stayVisibleWhenCovered` and `containerPointerEvents` to hand-written `OverlayInstance` objects, such as typed test fixtures and mocks.
