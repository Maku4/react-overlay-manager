import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { defineOverlay } from '../src/defineOverlay';
import { OverlayManagerCore } from '../src/manager/OverlayManagerCore';
import type { OverlayComponent, PromiseWithId, OverlayId } from '../src/types';

vi.useFakeTimers();

type NoProps = object;
type VoidResult = void;

const Dummy: OverlayComponent<NoProps, VoidResult> = defineOverlay<
  NoProps,
  void
>(() => React.createElement('div'));

describe('OverlayManagerCore - stacking behavior', () => {
  let manager: OverlayManagerCore<{ dummy: typeof Dummy }>;

  beforeEach(() => {
    manager = new OverlayManagerCore({ dummy: Dummy });
  });

  it('default is hide-previous: opening hides previous, closing shows previous', async () => {
    const p1: PromiseWithId<void> = manager.open('dummy');
    const id1: OverlayId = p1.id;

    const p2: PromiseWithId<void> = manager.open('dummy'); // default hide-previous
    const id2: OverlayId = p2.id;

    // After second open, first should be hidden
    expect(manager.getInstance(id1)!.visible).toBe(false);
    expect(manager.getInstance(id2)!.visible).toBe(true);

    // Close topmost (id2) with immediate removal
    manager.defaultExitDuration = 0;
    manager.getInstance(id2)!.close();
    vi.advanceTimersByTime(0);

    // id1 should be visible again
    expect(manager.getInstance(id1)!.visible).toBe(true);
    expect(manager.isOpen(id2)).toBe(false);
  });

  it('stack mode: opening does not hide previous; closing top does not alter others', () => {
    const p1: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'stack',
    });
    const id1: OverlayId = p1.id;

    const p2: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'stack',
    });
    const id2: OverlayId = p2.id;

    // Both visible
    expect(manager.getInstance(id1)!.visible).toBe(true);
    expect(manager.getInstance(id2)!.visible).toBe(true);

    // Close topmost (id2)
    manager.defaultExitDuration = 0;
    manager.getInstance(id2)!.close();
    vi.advanceTimersByTime(0);

    // id1 remains visible, id2 removed
    expect(manager.getInstance(id1)!.visible).toBe(true);
    expect(manager.isOpen(id2)).toBe(false);
  });

  it('per-open stackingBehavior overrides global', () => {
    // Set global to 'stack'
    manager.stackingBehavior = 'stack';

    const p1: PromiseWithId<void> = manager.open('dummy'); // inherits global stack
    const id1: OverlayId = p1.id;

    const p2: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'hide-previous',
    }); // override
    const id2: OverlayId = p2.id;

    // Because second used hide-previous, first gets hidden now
    expect(manager.getInstance(id1)!.visible).toBe(false);
    expect(manager.getInstance(id2)!.visible).toBe(true);

    // When closing topmost, first is shown again due to hide-previous behavior on top
    manager.defaultExitDuration = 0;
    manager.getInstance(id2)!.close();
    vi.advanceTimersByTime(0);

    expect(manager.getInstance(id1)!.visible).toBe(true);
  });

  it('closing top finds nearest non-closing previous even if an intermediate overlay is closing', () => {
    // Open A, then B; B hides A. Then open C; C hides B.
    const a: PromiseWithId<void> = manager.open('dummy');
    const idA: OverlayId = a.id;
    const b: PromiseWithId<void> = manager.open('dummy');
    const idB: OverlayId = b.id;
    const c: PromiseWithId<void> = manager.open('dummy');
    const idC: OverlayId = c.id;

    // Close B so it becomes invisible and isClosing=true, but keep it on stack (no timer yet)
    manager.getInstance(idB)!.close();

    // Now close C (topmost). We expect A to become visible, not B (which is closing)
    manager.defaultExitDuration = 0;
    manager.getInstance(idC)!.close();
    vi.advanceTimersByTime(0);

    expect(manager.isOpen(idC)).toBe(false);
    expect(manager.getInstance(idA)!.visible).toBe(true);
  });

  it('closeAll respects removal across mixed strategies', () => {
    // First opens with stack (visible), second with hide-previous (hides first), third with stack (keeps second visible)
    const a: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'stack',
    });
    const idA: OverlayId = a.id;
    const b: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'hide-previous',
    });
    const idB: OverlayId = b.id;
    const c: PromiseWithId<void> = manager.open('dummy', {
      stackingBehavior: 'stack',
    });
    const idC: OverlayId = c.id;

    expect(manager.getInstance(idA)!.visible).toBe(false); // hidden by b
    expect(manager.getInstance(idB)!.visible).toBe(true);
    expect(manager.getInstance(idC)!.visible).toBe(true);

    manager.defaultExitDuration = 0;
    manager.closeAll();
    vi.advanceTimersByTime(0);

    expect(manager.isOpen(idA)).toBe(false);
    expect(manager.isOpen(idB)).toBe(false);
    expect(manager.isOpen(idC)).toBe(false);
    expect(manager.getOpenCount()).toBe(0);
  });
});

describe('OverlayManagerCore - restoring covered overlays', () => {
  let manager: OverlayManagerCore<{ dummy: typeof Dummy }>;
  const open = (options?: Parameters<typeof manager.open<'dummy'>>[1]) =>
    manager.open('dummy', options).id;
  const visible = (id: OverlayId) => manager.getInstance(id)?.visible;
  const close = (id: OverlayId) => manager.getInstance(id)!.close();

  beforeEach(() => {
    manager = new OverlayManagerCore({ dummy: Dummy });
  });

  describe.each([
    { label: 'immediate exit', exit: 0 },
    { label: 'delayed exit', exit: 200 },
    { label: 'manual exit', exit: null },
  ])('with $label', ({ exit }) => {
    beforeEach(() => {
      manager.defaultExitDuration = exit;
    });

    it('shows the covered overlay when its cover closes before a stacked overlay above it', () => {
      const a = open();
      const b = open();
      const c = open({ stackingBehavior: 'stack' });
      expect(visible(a)).toBe(false);

      close(b);
      expect(visible(a)).toBe(true);
      expect(visible(c)).toBe(true);

      close(c);
      vi.advanceTimersByTime(200);
      expect(visible(a)).toBe(true);
    });

    it('shows the covered overlay when a stacked overlay closes first', () => {
      const a = open();
      const b = open();
      const c = open({ stackingBehavior: 'stack' });

      close(c);
      expect(visible(a)).toBe(false);
      expect(visible(b)).toBe(true);

      close(b);
      vi.advanceTimersByTime(200);
      expect(visible(a)).toBe(true);
    });

    it('keeps the bottom overlay covered until every overlay above it has closed', () => {
      const a = open();
      const b = open();
      const c = open();

      // Closing the middle overlay hands its cover on A to C
      close(b);
      expect(visible(a)).toBe(false);
      expect(visible(c)).toBe(true);
      vi.advanceTimersByTime(200);
      expect(visible(a)).toBe(false);

      close(c);
      expect(visible(a)).toBe(true);
    });

    it('closes from the top down, restoring one level at a time', () => {
      const a = open();
      const b = open();
      const c = open();

      close(c);
      expect(visible(b)).toBe(true);
      expect(visible(a)).toBe(false);

      close(b);
      expect(visible(a)).toBe(true);
    });

    it('leaves the overlays below a stacked overlay alone when a later overlay covers and releases it', () => {
      const a = open();
      const b = open({ stackingBehavior: 'stack' });
      const c = open();
      expect(visible(a)).toBe(true);
      expect(visible(b)).toBe(false);

      // B owned no cover, so C's cover on B ends with B instead of moving to A
      close(b);
      expect(visible(a)).toBe(true);
      expect(visible(c)).toBe(true);

      close(c);
      expect(visible(a)).toBe(true);
    });
  });

  it('keeps an explicitly hidden overlay hidden when the overlay above it closes', () => {
    manager.defaultExitDuration = 0;
    const a = open();
    manager.hide(a);
    const b = open();

    close(b);
    expect(visible(a)).toBe(false);

    manager.show(a);
    expect(visible(a)).toBe(true);
  });

  it('does not show a covered overlay that was explicitly hidden after it was covered', () => {
    manager.defaultExitDuration = 0;
    const a = open();
    const b = open();
    manager.hide(a);

    close(b);
    expect(visible(a)).toBe(false);
  });

  it('restores an overlay shown explicitly and hidden again only after show()', () => {
    manager.defaultExitDuration = 0;
    const a = open();
    const b = open();
    manager.hide(b);
    expect(visible(a)).toBe(false);

    manager.show(b);
    close(b);
    expect(visible(a)).toBe(true);
  });

  it('covers the nearest overlay that is not closing, even while an exit is pending', () => {
    manager.defaultExitDuration = null;
    const a = open();
    const b = open();
    close(b);
    expect(visible(a)).toBe(true);

    const c = open();
    expect(visible(a)).toBe(false);
    expect(visible(c)).toBe(true);

    close(c);
    expect(visible(a)).toBe(true);
  });

  it('ignores show() and hide() on a closing overlay', () => {
    manager.defaultExitDuration = null;
    const a = open();
    const listener = vi.fn();
    manager.subscribe(listener);
    close(a);
    listener.mockClear();

    manager.show(a);
    expect(manager.getInstance(a)).toMatchObject({
      visible: false,
      isClosing: true,
    });

    manager.hide(a);
    expect(manager.getInstance(a)).toMatchObject({
      visible: false,
      isClosing: true,
    });
    expect(listener).not.toHaveBeenCalled();

    manager.getInstance(a)!.onExitComplete();
    expect(manager.isOpen(a)).toBe(false);
  });

  it('closeAll closes the overlays present at the call without showing covered ones', () => {
    manager.defaultExitDuration = 200;
    const a = open();
    open();
    open({ stackingBehavior: 'stack' });
    open();
    const shown: OverlayId[] = [];
    manager.subscribe((event) => {
      if (event.type === 'SHOW') shown.push(event.id);
    });

    manager.closeAll();
    expect(shown).toEqual([]);
    expect(visible(a)).toBe(false);
    for (const instance of manager.getState().instances.values()) {
      expect(instance).toMatchObject({ visible: false, isClosing: true });
    }

    vi.advanceTimersByTime(200);
    expect(manager.getOpenCount()).toBe(0);
  });

  it('closeAll leaves an overlay opened by a listener during the call open', () => {
    manager.defaultExitDuration = 0;
    const a = open();
    const reopenedId = 'reopened' as OverlayId;
    let reopened = false;
    manager.subscribe((event) => {
      if (event.type === 'REMOVE' && event.id === a && !reopened) {
        reopened = true;
        open({ id: reopenedId });
      }
    });
    open();

    manager.closeAll();
    expect(manager.getInstance(reopenedId)).toMatchObject({
      visible: true,
      isClosing: false,
    });
  });

  it('closeAll closes the generations present at the call, not a reused ID reopened during it', () => {
    manager.defaultExitDuration = 0;
    const a = open({ id: 'reused' as OverlayId });
    let reopened = false;
    manager.subscribe((event) => {
      if (event.type === 'REMOVE' && event.id === a && !reopened) {
        reopened = true;
        open({ id: a });
      }
    });
    open();

    manager.closeAll();
    expect(manager.getInstance(a)).toMatchObject({
      visible: true,
      isClosing: false,
    });
  });

  it('gives a reused ID a fresh cover after it is reopened', () => {
    manager.defaultExitDuration = null;
    const a = open();
    const b = open({ id: 'reused' as OverlayId });
    close(b);
    expect(visible(a)).toBe(true);

    // Reopening the closing ID starts a new generation that covers A again
    open({ id: b });
    expect(visible(a)).toBe(false);
    expect(visible(b)).toBe(true);

    close(b);
    expect(visible(a)).toBe(true);
    manager.getInstance(b)!.onExitComplete();
    expect(visible(a)).toBe(true);
  });

  it('reopening a covered overlay by ID shows it and keeps its cover owner', () => {
    manager.defaultExitDuration = 0;
    const a = open({ id: 'a' as OverlayId });
    const b = open();
    open({ id: a });
    expect(visible(a)).toBe(true);
    expect(visible(b)).toBe(true);

    close(b);
    expect(visible(a)).toBe(true);
  });
});
