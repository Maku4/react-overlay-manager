import { afterEach, describe, expect, it, vi } from 'vitest';
import { createMovablePortalTarget } from '../src';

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

  it('ignores a mount that the DOM rejects', () => {
    const home = makeHost();
    const hostA = makeHost();
    const hostB = makeHost();
    const target = createMovablePortalTarget(home);

    const releaseA = target.mountIn(hostA);
    expect(() => target.mountIn(target.element!)).toThrow();
    releaseA();
    expect(home.lastChild).toBe(target.element);

    const releaseB = target.mountIn(hostB);
    expect(() => releaseB()).not.toThrow();
    expect(home.lastChild).toBe(target.element);
  });

  it('has no element and a no-op mountIn without a DOM', () => {
    vi.stubGlobal('document', undefined);

    const target = createMovablePortalTarget();

    expect(target.element).toBeNull();
    expect(() => target.mountIn({} as Element)()).not.toThrow();
  });
});
