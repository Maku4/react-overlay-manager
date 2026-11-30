import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMovablePortalTarget } from '../src/movablePortalTarget';

const created: HTMLElement[] = [];

function makeHost(parent: Element = document.body): HTMLElement {
  const host = document.createElement('section');
  host.appendChild(document.createElement('p'));
  parent.appendChild(host);
  created.push(host);
  return host;
}

afterEach(() => {
  created.splice(0).forEach((node) => node.remove());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Element.prototype as { moveBefore?: unknown }).moveBefore;
});

describe('createMovablePortalTarget', () => {
  it('creates one element attached to document.body by default', () => {
    const target = createMovablePortalTarget();
    created.push(target.element!);

    expect(target.element).toBeInstanceOf(HTMLDivElement);
    expect(target.element!.parentNode).toBe(document.body);
    expect(target.element).toBe(target.element);
  });

  it('attaches the element to a custom home', () => {
    const home = makeHost();
    const target = createMovablePortalTarget(home);

    expect(home.lastChild).toBe(target.element);
  });

  it('moves the element to the end of the host and back home on release', () => {
    const home = makeHost();
    const host = makeHost();
    const target = createMovablePortalTarget(home);
    const element = target.element!;

    const release = target.mountIn(host);
    expect(host.lastChild).toBe(element);
    expect(home.contains(element)).toBe(false);

    release();
    expect(home.lastChild).toBe(element);
    expect(target.element).toBe(element);
  });

  it('ignores repeated release calls', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);

    const releaseA = target.mountIn(hostA);
    releaseA();
    target.mountIn(hostB);
    releaseA();

    expect(hostB.lastChild).toBe(target.element);
  });

  it('keeps the latest host when a stale mount is released', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);

    const releaseA = target.mountIn(hostA);
    const releaseB = target.mountIn(hostB);
    releaseA();
    expect(hostB.lastChild).toBe(target.element);

    releaseB();
    expect(home.lastChild).toBe(target.element);
  });

  it('restores the previous active host when the latest mount is released', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);

    const releaseA = target.mountIn(hostA);
    const releaseB = target.mountIn(hostB);
    releaseB();
    expect(hostA.lastChild).toBe(target.element);

    releaseA();
    expect(home.lastChild).toBe(target.element);
  });

  it('skips a previous host that has left the document', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);

    target.mountIn(hostA);
    const releaseB = target.mountIn(hostB);
    hostA.remove();
    releaseB();

    expect(home.lastChild).toBe(target.element);
  });

  it('ends in the host after a mount, release, mount sequence (StrictMode effects)', () => {
    const home = makeHost();
    const host = makeHost();
    const target = createMovablePortalTarget(home);

    target.mountIn(host)();
    target.mountIn(host);

    expect(host.lastChild).toBe(target.element);
  });

  it('returns home without throwing when the host was detached first', () => {
    const home = makeHost();
    const host = makeHost();
    const target = createMovablePortalTarget(home);

    const release = target.mountIn(host);
    host.remove();

    expect(release).not.toThrow();
    expect(home.lastChild).toBe(target.element);
  });

  it('stays in a connected host when a later host is outside the document', () => {
    const home = makeHost();
    const connected = makeHost();
    const detached = document.createElement('section');
    const target = createMovablePortalTarget(home);

    const releaseConnected = target.mountIn(connected);
    const releaseDetached = target.mountIn(detached);
    expect(connected.lastChild).toBe(target.element);

    releaseDetached();
    expect(connected.lastChild).toBe(target.element);
    releaseConnected();
    expect(home.lastChild).toBe(target.element);
  });

  it('does not throw when home is detached', () => {
    const home = makeHost();
    const host = makeHost();
    const target = createMovablePortalTarget(home);

    const release = target.mountIn(host);
    home.remove();

    expect(release).not.toThrow();
    expect(home.lastChild).toBe(target.element);
  });

  it('moves with moveBefore when available', () => {
    const moveBefore = vi.fn(function (
      this: Element,
      node: Node,
      child: Node | null
    ) {
      this.insertBefore(node, child);
    });
    Object.defineProperty(Element.prototype, 'moveBefore', {
      value: moveBefore,
      configurable: true,
      writable: true,
    });
    const host = makeHost();
    const target = createMovablePortalTarget();
    created.push(target.element!);

    target.mountIn(host);

    expect(moveBefore).toHaveBeenCalledWith(target.element, null);
    expect(host.lastChild).toBe(target.element);
  });

  it('falls back to appendChild when moveBefore throws', () => {
    Object.defineProperty(Element.prototype, 'moveBefore', {
      value: () => {
        throw new DOMException('not allowed', 'HierarchyRequestError');
      },
      configurable: true,
      writable: true,
    });
    const host = makeHost();
    const target = createMovablePortalTarget();
    created.push(target.element!);

    target.mountIn(host);

    expect(host.lastChild).toBe(target.element);
  });

  it('creates the element in the document of a home from another document', () => {
    const otherDocument = document.implementation.createHTMLDocument('other');
    const target = createMovablePortalTarget(otherDocument.body);

    expect(target.element!.ownerDocument).toBe(otherDocument);
    expect(otherDocument.body.lastChild).toBe(target.element);

    const release = target.mountIn(
      otherDocument.body.appendChild(otherDocument.createElement('section'))
    );
    release();
    expect(otherDocument.body.lastChild).toBe(target.element);
  });

  it('returns home to its own document after a mount in another document', () => {
    const target = createMovablePortalTarget();
    created.push(target.element!);
    const otherDocument = document.implementation.createHTMLDocument('other');

    const release = target.mountIn(otherDocument.body);
    expect(target.element!.ownerDocument).toBe(otherDocument);
    release();

    expect(target.element!.ownerDocument).toBe(document);
    expect(document.body.lastChild).toBe(target.element);
  });

  it('rejects a mount into the element itself or its descendant', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);
    const inner = target.element!.appendChild(document.createElement('div'));

    const releaseA = target.mountIn(hostA);
    const releaseSelf = target.mountIn(target.element!);
    const releaseInner = target.mountIn(inner);
    expect(hostA.lastChild).toBe(target.element);
    releaseInner();
    releaseSelf();
    expect(hostA.lastChild).toBe(target.element);

    releaseA();
    expect(home.lastChild).toBe(target.element);

    const releaseB = target.mountIn(hostB);
    expect(hostB.lastChild).toBe(target.element);
    expect(() => releaseB()).not.toThrow();
    expect(home.lastChild).toBe(target.element);
  });

  it('reads a home function on each return', () => {
    const homeA = makeHost();
    const homeB = makeHost();
    const host = makeHost();
    let home: Element = homeA;
    const target = createMovablePortalTarget(() => home);
    expect(homeA.lastChild).toBe(target.element);

    const release = target.mountIn(host);
    home = homeB;
    release();
    expect(homeB.lastChild).toBe(target.element);
  });

  it('settles at the current home only when no host holds the element', () => {
    const homeA = makeHost();
    const homeB = makeHost();
    const host = makeHost();
    let home: Element = homeA;
    const target = createMovablePortalTarget(() => home);

    home = homeB;
    target.settle();
    expect(homeB.lastChild).toBe(target.element);

    const release = target.mountIn(host);
    home = homeA;
    target.settle();
    expect(host.lastChild).toBe(target.element);
    release();
    expect(homeA.lastChild).toBe(target.element);
  });

  it('focuses again the element that had focus when appendChild moved it', () => {
    const host = makeHost();
    const target = createMovablePortalTarget();
    created.push(target.element!);
    const input = target.element!.appendChild(document.createElement('input'));
    input.focus();
    expect(document.activeElement).toBe(input);
    const focus = vi.spyOn(input, 'focus');

    const release = target.mountIn(host);
    expect(host.lastChild).toBe(target.element);
    expect(document.activeElement).toBe(input);

    release();
    expect(document.body.lastChild).toBe(target.element);
    expect(document.activeElement).toBe(input);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('does not refocus after a moveBefore move', () => {
    Object.defineProperty(Element.prototype, 'moveBefore', {
      value(this: Element, node: Node, child: Node | null) {
        this.insertBefore(node, child);
      },
      configurable: true,
      writable: true,
    });
    const host = makeHost();
    const target = createMovablePortalTarget();
    created.push(target.element!);
    const input = target.element!.appendChild(document.createElement('input'));
    input.focus();
    const focus = vi.spyOn(input, 'focus');

    target.mountIn(host);

    expect(host.lastChild).toBe(target.element);
    expect(focus).not.toHaveBeenCalled();
  });

  it('has no element and a no-op mountIn without a DOM', () => {
    vi.stubGlobal('document', undefined);

    const target = createMovablePortalTarget();

    expect(target.element).toBeNull();
    expect(() => target.mountIn({} as Element)()).not.toThrow();
  });
});
