---
'@react-overlay-manager/core': minor
---

Added a `zIndexStrategy` prop to `<OverlayManager>` (and exported the `ZIndexStrategy` type) to control how container `z-index` values are assigned from `zIndexBase`:

- `'stack-index'` (default, unchanged from 0.5): each container gets `zIndexBase` plus its position in the stack. Hidden overlays count, so a deep chain of hidden overlays raises the visible one.
- `'visible'`: each container gets `zIndexBase` plus the number of visible or closing overlays below it in the stack. Hidden overlays take no step, a closing overlay keeps its step until its exit finishes, and a container's `z-index` can change while it is open when an overlay below it is hidden, shown or removed. With the default `'hide-previous'`, the single visible overlay sits at `zIndexBase` when no visible or closing overlay is below it (closing a hidden overlay with a delayed exit temporarily raises the ones above it until it is removed).

Use `'visible'` when your app has fixed layers just above `zIndexBase` (such as a confirm dialog or toast layer) and overlays must stay below them however many hidden overlays are in the stack, which is typical with `stayVisibleWhenCovered`. Note that with `'visible'`, a just-covered overlay and the overlay that covered it get the same `z-index` when no visible or closing overlay sits between them in the stack. In one portal target, DOM order still draws the new one on top; across different portal targets in the same stacking context where the new overlay's target comes earlier in the DOM, the covered overlay draws above the new one while it plays a hide animation, so use `'stack-index'`, one portal target, or no hide animation in that setup. (If a portal target sits inside a parent with its own stacking context, that parent's `z-index` decides paint order under either strategy.)
