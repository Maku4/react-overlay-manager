import { describe, it, expect, beforeEach, vi } from 'vitest';
import React from 'react';
import { defineOverlay } from '../src/defineOverlay';
import { OverlayManagerCore } from '../src/manager/OverlayManagerCore';
import type { OverlayComponent, OverlayId } from '../src/types';

vi.useFakeTimers();

const Dummy: OverlayComponent<{ label?: string }, void> = defineOverlay<
  { label?: string },
  void
>(() => React.createElement('div'));

describe('OverlayManagerCore - stayVisibleWhenCovered', () => {
  let manager: OverlayManagerCore<{ dummy: typeof Dummy }>;
  const open = (options?: Parameters<typeof manager.open<'dummy'>>[1]) =>
    manager.open('dummy', options).id;
  const visible = (id: OverlayId) => manager.getInstance(id)?.visible;
  const close = (id: OverlayId) => manager.getInstance(id)!.close();

  beforeEach(() => {
    manager = new OverlayManagerCore({ dummy: Dummy });
    manager.defaultExitDuration = 0;
  });

  it('is exposed on the instance and not passed to the component', () => {
    const kept = open({ stayVisibleWhenCovered: true, label: 'panel' });
    const plain = open({ stackingBehavior: 'stack' });

    expect(manager.getInstance(kept)!.stayVisibleWhenCovered).toBe(true);
    expect(manager.getInstance(plain)!.stayVisibleWhenCovered).toBe(false);
    expect(manager.getInstance(kept)!.props).not.toHaveProperty(
      'stayVisibleWhenCovered'
    );
    expect(manager.getInstance(kept)!.props).toHaveProperty('label', 'panel');
  });

  it('stays visible when a later default overlay opens above it', () => {
    const panel = open({ stayVisibleWhenCovered: true });
    const dialog = open();

    expect(visible(panel)).toBe(true);
    expect(visible(dialog)).toBe(true);

    close(dialog);
    expect(visible(panel)).toBe(true);
  });

  it('lets the later overlay hide the nearest overlay below the kept one', () => {
    const base = open();
    const panel = open({
      stayVisibleWhenCovered: true,
      stackingBehavior: 'stack',
    });
    const dialog = open();

    expect(visible(base)).toBe(false);
    expect(visible(panel)).toBe(true);
    expect(visible(dialog)).toBe(true);

    close(dialog);
    expect(visible(base)).toBe(true);
    expect(visible(panel)).toBe(true);
  });

  it('skips every kept overlay when choosing what to hide', () => {
    const base = open();
    const first = open({
      stayVisibleWhenCovered: true,
      stackingBehavior: 'stack',
    });
    const second = open({
      stayVisibleWhenCovered: true,
      stackingBehavior: 'stack',
    });
    const dialog = open();

    expect(visible(base)).toBe(false);
    expect(visible(first)).toBe(true);
    expect(visible(second)).toBe(true);

    close(dialog);
    expect(visible(base)).toBe(true);
    expect(visible(first)).toBe(true);
    expect(visible(second)).toBe(true);
  });

  it('hides nothing when only kept overlays are below', () => {
    const first = open({ stayVisibleWhenCovered: true });
    const second = open({ stayVisibleWhenCovered: true });
    const dialog = open();

    expect(visible(first)).toBe(true);
    expect(visible(second)).toBe(true);
    expect(visible(dialog)).toBe(true);
  });

  it('leaves kept overlays alone when a later overlay opens with stack', () => {
    const base = open();
    const panel = open({
      stayVisibleWhenCovered: true,
      stackingBehavior: 'stack',
    });
    const toast = open({ stackingBehavior: 'stack' });

    expect(visible(base)).toBe(true);
    expect(visible(panel)).toBe(true);
    expect(visible(toast)).toBe(true);
  });

  it('applies its own stacking behavior to the overlay below it', () => {
    const base = open();
    const panel = open({ stayVisibleWhenCovered: true });
    expect(visible(base)).toBe(false);

    // The dialog skips the panel and also hides the base
    const dialog = open();
    expect(visible(panel)).toBe(true);

    close(panel);
    expect(visible(base)).toBe(false);

    close(dialog);
    expect(visible(base)).toBe(true);
  });

  it('can still be hidden and shown explicitly', () => {
    const panel = open({ stayVisibleWhenCovered: true });
    const dialog = open();

    manager.hide(panel);
    expect(visible(panel)).toBe(false);

    close(dialog);
    expect(visible(panel)).toBe(false);

    manager.show(panel);
    expect(visible(panel)).toBe(true);
  });

  it('is closed by closeAll', async () => {
    const panel = manager.open('dummy', { stayVisibleWhenCovered: true });
    const dialog = manager.open('dummy');

    manager.closeAll();
    await expect(panel).resolves.toBeUndefined();
    await expect(dialog).resolves.toBeUndefined();
    expect(manager.getOpenCount()).toBe(0);
  });

  it('applies to a reused ID only for the generation opened with it', () => {
    manager.defaultExitDuration = null;
    const id = 'panel' as OverlayId;
    open({ id, stayVisibleWhenCovered: true });
    close(id);

    open({ id });
    expect(manager.getInstance(id)!.stayVisibleWhenCovered).toBe(false);
    open();
    expect(visible(id)).toBe(false);
  });
});
