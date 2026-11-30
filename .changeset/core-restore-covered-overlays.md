---
'@react-overlay-manager/core': patch
---

Closing an overlay now shows the overlay it hid with `'hide-previous'`, not whatever non-closing overlay happens to be on top of the stack. Before, some close orders left an overlay hidden for good (for example, opening A and B with `'hide-previous'` and C with `'stack'`, then closing B and C left A hidden), and closing an overlay could show one that had been hidden with `hide()`.

The manager now remembers which overlay each `'hide-previous'` open hid (`'stack'` hides nothing). Closing an overlay shows the one it hid unless that overlay is closing, was hidden with `hide()` or is still hidden by another open overlay. When an overlay closes while a newer overlay hides it, the newer overlay takes over and keeps the lower one hidden until it closes too. A new `'hide-previous'` overlay no longer picks a closing overlay as the one to hide, so the overlay below it is hidden as expected.

`show()` and `hide()` now do nothing on a closing overlay. Before, `show()` made it visible again and both cleared `isClosing`, which could prevent the overlay from being removed after its exit animation.

`closeAll()` now closes the overlays present at the call from the bottom up and does not show covered overlays on the way, unless a listener closes or shows another overlay during the call.

`onExitComplete()` now does nothing until the overlay is closing. Before, an animation library that also reports the exit of a merely hidden overlay, such as Framer Motion's `AnimatePresence`, could remove a covered overlay and leave its promise pending.

After an open or close, the manager skips its own follow-up `HIDE` or `SHOW` event for an overlay when a listener for the preceding event already changed that overlay's visibility, closed it or replaced it, so hiding and showing it does not duplicate `SHOW` and calling `update()` alone does not suppress it. The overlay restored by a close is still reported with `SHOW` even if a listener removed or reopened the closed ID, as long as the restored overlay is still the same instance, is not closing and its visibility was not changed again by a listener (for example, reopening the closed ID with `'hide-previous'` covers it again and suppresses `SHOW`). Listeners still run synchronously in subscription order, so an earlier listener can change the manager's state before a later listener receives the same event.
