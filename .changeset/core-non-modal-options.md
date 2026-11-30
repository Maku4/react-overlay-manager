---
'@react-overlay-manager/core': minor
---

Two new `open()` options for non-modal overlays:

- `keepVisible: true` keeps an overlay visible when a later overlay opens with `'hide-previous'`. The later overlay hides the nearest overlay below it that was not opened with `keepVisible`, or nothing. `hide()`, `close()` and `closeAll()` still apply. Before, keeping a floating panel visible required every later `open()` call to pass `stackingBehavior: 'stack'`.
- `containerPointerEvents: 'none'` lets clicks pass through the full-viewport container the manager renders around a visible overlay. The overlay sets `pointer-events: auto` on its own interactive element. The default `'auto'` keeps the current behavior.

Both values are available on the overlay instance, and `ContainerPointerEvents` is exported. `keepVisible` and `containerPointerEvents` are now reserved option names, so an overlay component prop with either name is no longer passed to the component.

Migration:

- If one of your overlay components has a prop named `keepVisible` or `containerPointerEvents`, rename it. The call still type-checks when the types match, but the value no longer reaches the component.
- `OverlayInstance` has two new required fields, `keepVisible` and `containerPointerEvents`. Add them to hand-written instance objects such as typed test fixtures and mocks.
