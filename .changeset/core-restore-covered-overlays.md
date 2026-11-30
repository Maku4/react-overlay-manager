---
'@react-overlay-manager/core': patch
---

Closing an overlay now shows the overlay it hid with `'hide-previous'`, not whatever overlay happens to be on top of the stack. Before, some close orders left an overlay hidden for good, for example closing a dialog while a `'stack'` overlay was open above it, and closing an overlay could show one that had been hidden with `hide()`.

The manager now remembers which overlay each `'hide-previous'` open hid. When an overlay closes while a newer overlay hides it, the newer overlay keeps the lower one hidden until it closes too. An overlay hidden with `hide()` stays hidden until `show()`. A new overlay no longer picks an overlay that is still playing its exit as the one to hide, so the overlay below it is hidden as expected.

`show()` and `hide()` now do nothing for an overlay that is closing. Before, `show()` made it visible again and both cleared `isClosing`, which could keep the overlay from being removed after its exit animation.

`closeAll()` closes the overlays that are open when it is called, from the bottom up, and no longer shows covered overlays for a moment while it runs.

`onExitComplete()` now does nothing until the overlay is closing. Before, an animation library that also reports the exit of a hidden overlay, such as Framer Motion's `AnimatePresence`, could remove an overlay that was only covered and leave its promise pending.

A `SHOW` or `HIDE` event that follows an open or a close is no longer emitted when a listener for the earlier event has already changed that overlay again.
