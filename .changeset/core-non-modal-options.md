---
'@react-overlay-manager/core': minor
---

Two new `open()` options for non-modal overlays:

- `keepVisible: true` keeps an overlay visible when a later overlay opens with `'hide-previous'`. The later overlay hides the nearest overlay below it that was not opened with `keepVisible`, or nothing. `hide()`, `close()` and `closeAll()` still apply. Before, keeping a floating panel visible required every later `open()` call to pass `stackingBehavior: 'stack'`.
- `containerPointerEvents: 'none'` lets clicks pass through the full-viewport container the manager renders around a visible overlay. The overlay sets `pointer-events: auto` on its own interactive element. The default `'auto'` keeps the current behavior.

Both values are available on the overlay instance, and `ContainerPointerEvents` is exported. `keepVisible` and `containerPointerEvents` are now reserved option names, so an overlay component prop with either name is no longer passed to the component.
