---
'@react-overlay-manager/core': minor
---

Hidden overlays no longer take a `z-index` step. Each overlay container now gets `zIndexBase` plus the number of visible or closing overlays below it in the stack, instead of `zIndexBase + index`. A closing overlay keeps its step until its exit finishes, and a container's `z-index` can change while it is open when an overlay below it is hidden, shown or removed. With the default `'hide-previous'`, the single visible overlay sits at `zIndexBase` however deep the stack is, while visible overlays opened with `'stack'` or `stayVisibleWhenCovered` still increase in open order.

Migration: if your app relied on a deep stack getting a higher `z-index`, raise `zIndexBase` or render the higher layer into its own `portalTarget`.
