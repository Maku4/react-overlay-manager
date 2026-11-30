import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { defineOverlay } from '../src/defineOverlay';
import { OverlayManagerCore } from '../src/manager/OverlayManagerCore';
import { STAY_VISIBLE_OVERLAYS_ATTRIBUTE } from '../src';
import type { OverlayDefaultOptions, OverlayId } from '../src/types';

type P = { label?: string };

const define = (defaults?: OverlayDefaultOptions) =>
  defineOverlay<P, void>(() => React.createElement('div'), defaults);

function containers(): Element[] {
  return Array.from(
    document.querySelectorAll(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  containers().forEach((node) => node.remove());
  vi.useRealTimers();
});

describe('defineOverlay defaults', () => {
  it('leaves a component without defaults unchanged', () => {
    const Plain = define();
    const manager = new OverlayManagerCore({ plain: Plain });

    const instance = manager.getInstance(manager.open('plain').id)!;

    expect(instance.stayVisibleWhenCovered).toBe(false);
    expect(instance.containerPointerEvents).toBe('auto');
    expect(instance.stackingBehavior).toBe('hide-previous');
    expect(instance.portalTarget).toBe(document.body);
    expect(containers()).toHaveLength(0);
  });

  it('applies to registry keys and to components opened directly', () => {
    const Stacked = define({ stackingBehavior: 'stack' });
    const manager = new OverlayManagerCore({ stacked: Stacked });

    const byKey = manager.getInstance(manager.open('stacked').id)!;
    const direct = manager.getInstance(manager.open(Stacked).id)!;

    expect(byKey.stackingBehavior).toBe('stack');
    expect(direct.stackingBehavior).toBe('stack');
  });

  it('lets open() options win, then definition defaults, then the manager', () => {
    const Defaults = define({
      stackingBehavior: 'stack',
      containerPointerEvents: 'none',
    });
    const manager = new OverlayManagerCore({ d: Defaults });
    manager.stackingBehavior = 'hide-previous';

    const fromOpen = manager.getInstance(
      manager.open('d', {
        stackingBehavior: 'hide-previous',
        containerPointerEvents: 'auto',
      }).id
    )!;
    const fromDefinition = manager.getInstance(manager.open('d').id)!;

    expect(fromOpen.stackingBehavior).toBe('hide-previous');
    expect(fromOpen.containerPointerEvents).toBe('auto');
    expect(fromDefinition.stackingBehavior).toBe('stack');
    expect(fromDefinition.containerPointerEvents).toBe('none');
  });

  it('treats undefined as omitted and null or false as values', () => {
    vi.useFakeTimers();
    const target = document.createElement('section');
    const Defaults = define({
      stayVisibleWhenCovered: true,
      portalTarget: target,
      exitDuration: 500,
    });
    const manager = new OverlayManagerCore({ d: Defaults });
    manager.defaultExitDuration = 0;

    const omitted = manager.getInstance(
      manager.open('d', {
        stayVisibleWhenCovered: undefined,
        portalTarget: undefined,
        exitDuration: undefined,
      }).id
    )!;
    expect(omitted.stayVisibleWhenCovered).toBe(true);
    expect(omitted.portalTarget).toBe(target);

    const overridden = manager.getInstance(
      manager.open('d', {
        stayVisibleWhenCovered: false,
        portalTarget: null,
        exitDuration: null,
      }).id
    )!;
    expect(overridden.stayVisibleWhenCovered).toBe(false);
    expect(overridden.portalTarget).toBeNull();

    omitted.close();
    overridden.close();
    vi.advanceTimersByTime(499);
    expect(manager.isOpen(omitted.id)).toBe(true);
    vi.advanceTimersByTime(1);
    expect(manager.isOpen(omitted.id)).toBe(false);
    // exitDuration: null waits for onExitComplete()
    vi.advanceTimersByTime(10_000);
    expect(manager.isOpen(overridden.id)).toBe(true);
  });

  it('keeps an id default out and options out of the props', () => {
    const Defaults = define({
      stackingBehavior: 'stack',
      ...({ id: 'fixed' } as object),
    });
    const manager = new OverlayManagerCore({ d: Defaults });

    const first = manager.open('d', { label: 'a' }).id;
    const second = manager.open('d').id;

    expect(first).not.toBe(second);
    expect(manager.getInstance(first)!.props).toEqual({
      label: 'a',
      manager,
    });
  });

  it('copies the defaults object when the component is defined', () => {
    const defaults: OverlayDefaultOptions = { stackingBehavior: 'stack' };
    const Defaults = define(defaults);
    defaults.stackingBehavior = 'hide-previous';
    const manager = new OverlayManagerCore({ d: Defaults });

    expect(manager.getInstance(manager.open('d').id)!.stackingBehavior).toBe(
      'stack'
    );
  });
});

describe('stayVisibleWhenCovered routing', () => {
  const Floating = define({ stayVisibleWhenCovered: true });

  it('renders into one stay-visible container per manager, created on first use', () => {
    const manager = new OverlayManagerCore({ floating: Floating });
    const other = new OverlayManagerCore({ floating: Floating });
    expect(containers()).toHaveLength(0);

    const a = manager.getInstance(manager.open('floating').id)!;
    const b = manager.getInstance(manager.open('floating').id)!;
    const c = other.getInstance(other.open('floating').id)!;

    expect(a.portalTarget).toBe(b.portalTarget);
    expect(c.portalTarget).not.toBe(a.portalTarget);
    const container = a.portalTarget!;
    expect(container.hasAttribute(STAY_VISIBLE_OVERLAYS_ATTRIBUTE)).toBe(true);
    expect(container.style.display).toBe('contents');
    expect(container.parentNode).toBe(document.body);
    expect(containers()).toHaveLength(2);
  });

  it('defaults containerPointerEvents to none and keeps an explicit auto', () => {
    const manager = new OverlayManagerCore({ floating: Floating });

    const implied = manager.getInstance(manager.open('floating').id)!;
    const explicit = manager.getInstance(
      manager.open('floating', { containerPointerEvents: 'auto' }).id
    )!;
    const plain = manager.getInstance(
      manager.open('floating', { stayVisibleWhenCovered: false }).id
    )!;
    const AutoFloating = define({
      stayVisibleWhenCovered: true,
      containerPointerEvents: 'auto',
    });
    const fromDefinition = manager.getInstance(manager.open(AutoFloating).id)!;

    expect(implied.containerPointerEvents).toBe('none');
    expect(explicit.containerPointerEvents).toBe('auto');
    expect(plain.containerPointerEvents).toBe('auto');
    expect(plain.portalTarget).toBe(document.body);
    expect(fromDefinition.containerPointerEvents).toBe('auto');
  });

  it('applies when stayVisibleWhenCovered is passed to open() only', () => {
    const manager = new OverlayManagerCore({ plain: define() });

    const instance = manager.getInstance(
      manager.open('plain', { stayVisibleWhenCovered: true }).id
    )!;

    expect(
      instance.portalTarget!.hasAttribute(STAY_VISIBLE_OVERLAYS_ATTRIBUTE)
    ).toBe(true);
    expect(instance.containerPointerEvents).toBe('none');
  });

  it('opts out with an explicit portalTarget at open or definition level, including null', () => {
    const layer = document.createElement('section');
    const WithTarget = define({
      stayVisibleWhenCovered: true,
      portalTarget: layer,
    });
    const WithNull = define({
      stayVisibleWhenCovered: true,
      portalTarget: null,
    });
    const manager = new OverlayManagerCore({
      floating: Floating,
      withTarget: WithTarget,
      withNull: WithNull,
    });
    const own = document.createElement('aside');

    const atOpen = manager.getInstance(
      manager.open('floating', { portalTarget: own }).id
    )!;
    const nullAtOpen = manager.getInstance(
      manager.open('floating', { portalTarget: null }).id
    )!;
    const atDefinition = manager.getInstance(manager.open('withTarget').id)!;
    const nullAtDefinition = manager.getInstance(manager.open('withNull').id)!;

    expect(atOpen.portalTarget).toBe(own);
    expect(nullAtOpen.portalTarget).toBeNull();
    expect(atDefinition.portalTarget).toBe(layer);
    expect(nullAtDefinition.portalTarget).toBeNull();
    expect(atOpen.containerPointerEvents).toBe('none');
    expect(containers()).toHaveLength(0);
  });

  it("does not count the manager's default portal target as explicit", () => {
    const layer = document.body.appendChild(document.createElement('main'));
    const manager = new OverlayManagerCore({ floating: Floating });
    manager.defaultPortalTarget = layer;

    const instance = manager.getInstance(manager.open('floating').id)!;

    expect(instance.portalTarget).not.toBe(layer);
    expect(instance.portalTarget!.parentNode).toBe(layer);
    layer.remove();
  });

  it('keeps the portal target across hide, show, update and reopen of the same id', () => {
    const manager = new OverlayManagerCore({ floating: Floating });
    manager.defaultExitDuration = null;
    const id = manager.open('floating', { id: 'f' as OverlayId }).id;
    const target = manager.getInstance(id)!.portalTarget;

    manager.hide(id);
    manager.show(id);
    manager.update(id, { label: 'x' });
    manager.hide(id);
    manager.open('floating', {
      id,
      portalTarget: document.createElement('div'),
    });

    expect(manager.getInstance(id)!.portalTarget).toBe(target);
  });

  it('keeps the container after its overlays are removed', () => {
    const manager = new OverlayManagerCore({ floating: Floating });
    manager.defaultExitDuration = 0;
    const first = manager.getInstance(manager.open('floating').id)!;
    const container = first.portalTarget;

    first.close();
    expect(manager.getOpenCount()).toBe(0);
    expect(container!.isConnected).toBe(true);

    const second = manager.getInstance(manager.open('floating').id)!;
    expect(second.portalTarget).toBe(container);
  });

  it('moves the container to a new default portal target while nothing hosts it', () => {
    const layerA = document.body.appendChild(document.createElement('main'));
    const layerB = document.body.appendChild(document.createElement('main'));
    const manager = new OverlayManagerCore({ floating: Floating });
    const container = manager.getInstance(
      manager.open('floating').id
    )!.portalTarget!;

    manager.defaultPortalTarget = layerA;
    expect(container.parentNode).toBe(layerA);
    manager.defaultPortalTarget = layerB;
    expect(container.parentNode).toBe(layerB);
    manager.defaultPortalTarget = null;
    expect(container.parentNode).toBe(document.body);

    layerA.remove();
    layerB.remove();
  });

  it('renders nothing without a DOM', () => {
    vi.stubGlobal('document', undefined);
    const manager = new OverlayManagerCore({ floating: Floating });

    const instance = manager.getInstance(manager.open('floating').id)!;

    expect(instance.portalTarget).toBeNull();
    expect(instance.stayVisibleWhenCovered).toBe(true);
  });
});
