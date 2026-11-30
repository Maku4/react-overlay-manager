import { beforeEach, describe, expect, it } from 'vitest';
import React from 'react';
import { defineOverlay } from '../src/defineOverlay';
import { OverlayManagerCore } from '../src/manager/OverlayManagerCore';
import type { ManagerEvent } from '../src/manager/events.types';
import type { OverlayComponent, OverlayId } from '../src/types';

const Dummy: OverlayComponent<object, void> = defineOverlay<object, void>(() =>
  React.createElement('div')
);

type Registry = { dummy: typeof Dummy };

describe('onExitComplete on an overlay that is not closing', () => {
  let manager: OverlayManagerCore<Registry>;

  beforeEach(() => {
    manager = new OverlayManagerCore({ dummy: Dummy });
    manager.defaultExitDuration = 0;
  });

  it('keeps a covered overlay whose exit animation reported completion', async () => {
    const a = manager.open('dummy');
    const b = manager.open('dummy');
    const c = manager.open('dummy');

    // Hiding b plays its exit animation, which calls the injected callback
    manager.getInstance(b.id)!.onExitComplete();

    expect(manager.isOpen(b.id)).toBe(true);

    manager.getInstance(c.id)!.close();
    expect(manager.getInstance(b.id)!.visible).toBe(true);

    manager.getInstance(b.id)!.close();
    await expect(b).resolves.toBeUndefined();
    expect(manager.getInstance(a.id)!.visible).toBe(true);
  });

  it('does not let a reopened ID cover itself', () => {
    const id = 'panel' as OverlayId;
    manager.open('dummy', { id });
    const b = manager.open('dummy');

    manager.getInstance(id)!.onExitComplete();
    manager.open('dummy', { id });
    manager.getInstance(b.id)!.close();

    expect(manager.getInstance(id)!.visible).toBe(true);
    expect(manager.getOpenCount()).toBe(1);
  });

  it('still removes a closed overlay that waits for its exit', () => {
    const a = manager.open('dummy', { exitDuration: null });

    manager.getInstance(a.id)!.close();
    expect(manager.isOpen(a.id)).toBe(true);

    manager.getInstance(a.id)!.onExitComplete();
    expect(manager.isOpen(a.id)).toBe(false);
  });
});

describe('events when a listener changes the stack', () => {
  let manager: OverlayManagerCore<Registry>;

  beforeEach(() => {
    manager = new OverlayManagerCore({ dummy: Dummy });
    manager.defaultExitDuration = 0;
  });

  it('does not emit SHOW for an overlay a HIDE listener covered again', () => {
    const a = manager.open('dummy');
    const b = manager.open('dummy');
    const staleShows: OverlayId[] = [];
    let reopened = false;

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'HIDE' && event.id === b.id && !reopened) {
        reopened = true;
        manager.open('dummy');
      }
      if (event.type === 'SHOW' && !manager.getInstance(event.id)?.visible) {
        staleShows.push(event.id);
      }
    });

    manager.getInstance(b.id)!.close();

    expect(manager.getInstance(a.id)!.visible).toBe(false);
    expect(staleShows).toEqual([]);
  });

  it('does not emit HIDE for an overlay an OPEN listener showed again', () => {
    const a = manager.open('dummy');
    const staleHides: OverlayId[] = [];

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'OPEN') {
        manager.getInstance(a.id)!.close();
      }
      if (event.type === 'HIDE' && event.id === a.id) {
        staleHides.push(event.id);
      }
    });

    manager.open('dummy');

    // The close itself reports the hide once; the open must not repeat it
    expect(staleHides).toEqual([a.id]);
  });

  it('emits SHOW once when a HIDE listener hides and shows the restored overlay', () => {
    const a = manager.open('dummy');
    const b = manager.open('dummy');
    const shows: OverlayId[] = [];

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'HIDE' && event.id === b.id) {
        manager.hide(a.id);
        manager.show(a.id);
      }
      if (event.type === 'SHOW') shows.push(event.id);
    });

    manager.getInstance(b.id)!.close();

    expect(manager.getInstance(a.id)!.visible).toBe(true);
    expect(shows).toEqual([a.id]);
  });

  it('still emits SHOW when a HIDE listener only updates the restored overlay', () => {
    const a = manager.open('dummy');
    const b = manager.open('dummy');
    const shows: OverlayId[] = [];

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'HIDE' && event.id === b.id) {
        manager.update(a.id, {});
      }
      if (event.type === 'SHOW') shows.push(event.id);
    });

    manager.getInstance(b.id)!.close();

    expect(shows).toEqual([a.id]);
  });

  it('does not emit SHOW for a restored overlay a HIDE listener closed', () => {
    const a = manager.open('dummy', { exitDuration: 300 });
    const b = manager.open('dummy');
    const shows: OverlayId[] = [];

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'HIDE' && event.id === b.id) {
        manager.getInstance(a.id)!.close();
      }
      if (event.type === 'SHOW') shows.push(event.id);
    });

    manager.getInstance(b.id)!.close();

    expect(manager.getInstance(a.id)!.isClosing).toBe(true);
    expect(shows).toEqual([]);
  });

  it('emits SHOW for the restored overlay when a HIDE listener completes the exit', () => {
    const a = manager.open('dummy');
    const b = manager.open('dummy', { exitDuration: null });
    const events: string[] = [];

    manager.subscribe((event: ManagerEvent<Registry>) => {
      events.push(`${event.type}:${event.id}`);
      if (event.type === 'HIDE' && event.id === b.id) {
        manager.getInstance(b.id)!.onExitComplete();
      }
    });

    manager.getInstance(b.id)!.close();

    expect(events).toEqual([`HIDE:${b.id}`, `REMOVE:${b.id}`, `SHOW:${a.id}`]);
  });

  it('emits SHOW for the restored overlay when a HIDE listener reopens the closed ID', () => {
    const id = 'second' as OverlayId;
    const a = manager.open('dummy');
    manager.open('dummy', { id, exitDuration: 300 });
    const shows: OverlayId[] = [];
    let reopened = false;

    manager.subscribe((event: ManagerEvent<Registry>) => {
      if (event.type === 'HIDE' && event.id === id && !reopened) {
        reopened = true;
        manager.open('dummy', { id, stackingBehavior: 'stack' });
      }
      if (event.type === 'SHOW') shows.push(event.id);
    });

    manager.getInstance(id)!.close();

    expect(manager.getInstance(a.id)!.visible).toBe(true);
    expect(shows).toEqual([a.id]);
  });
});
