import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { StrictMode, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { renderToString } from 'react-dom/server';
import { hydrateRoot, type Root } from 'react-dom/client';
import {
  createOverlayManager,
  defineOverlay,
  OverlayManager,
  STAY_VISIBLE_OVERLAYS_ATTRIBUTE,
  StayVisibleOverlays,
  type OverlayId,
} from '../src';
import { getStayVisibleContainer } from '../src/stayVisible/container';

const Floating = defineOverlay<{ label?: string }, void>(
  ({ label = 'Floating' }) => {
    const [count, setCount] = useState(0);
    return (
      <div data-testid={label}>
        <button type="button" onClick={() => setCount((c) => c + 1)}>
          {label} {count}
        </button>
        <input aria-label={`${label} input`} />
      </div>
    );
  },
  { stayVisibleWhenCovered: true }
);

/** A stay-visible overlay that tries to host the container it renders in. */
const SelfHosting = defineOverlay<object, void>(
  () => (
    <div data-testid="self-hosting">
      <StayVisibleOverlays data-testid="self-hosting-slot" />
    </div>
  ),
  { stayVisibleWhenCovered: true }
);

const HostDialog = defineOverlay<
  { label?: string; active?: boolean; children?: ReactNode },
  void
>(({ label = 'Host', active, children }) => (
  <div role="dialog" aria-label={label}>
    <form aria-label={`${label} form`}>
      <input aria-label={`${label} field`} />
    </form>
    {children}
    <StayVisibleOverlays active={active} data-testid={`${label} slot`} />
  </div>
));

const PlainDialog = defineOverlay<object, void>(() => (
  <div role="dialog" aria-label="Plain" />
));

function makeManager() {
  return createOverlayManager({
    floating: Floating,
    selfHosting: SelfHosting,
    host: HostDialog,
    plain: PlainDialog,
  });
}
type Manager = ReturnType<typeof makeManager>;

function containerOf(manager: Manager): HTMLElement {
  return getStayVisibleContainer(manager)!.element!;
}

async function open(
  manager: Manager,
  ...args: Parameters<Manager['open']>
): Promise<OverlayId> {
  let id!: OverlayId;
  await act(async () => {
    id = (manager.open as (...a: unknown[]) => { id: OverlayId })(...args).id;
  });
  return id;
}

async function close(manager: Manager, id: OverlayId) {
  await act(async () => manager.getInstance(id)!.close());
}

function slot(label = 'Host') {
  return screen.getByTestId(`${label} slot`);
}

afterEach(() => {
  // Unmounting releases hosts, which returns containers to document.body
  cleanup();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document
    .querySelectorAll(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)
    .forEach((node) => node.remove());
});

describe.each([
  { mode: 'default', strict: false },
  { mode: 'StrictMode', strict: true },
])('StayVisibleOverlays in a managed overlay ($mode)', ({ strict }) => {
  function setup() {
    const overlays = makeManager();
    const tree = (
      <OverlayManager manager={overlays} defaultExitDuration={null} />
    );
    render(strict ? <StrictMode>{tree}</StrictMode> : tree);
    return overlays;
  }

  it('hosts the stay-visible container while the host overlay is visible and keeps overlay state', async () => {
    const overlays = setup();
    await open(overlays, 'floating');
    fireEvent.click(screen.getByRole('button', { name: 'Floating 0' }));
    const button = screen.getByRole('button', { name: 'Floating 1' });
    const container = containerOf(overlays);
    expect(container.parentNode).toBe(document.body);

    const host = await open(overlays, 'host');

    expect(slot().lastChild).toBe(container);
    expect(slot().style.display).toBe('contents');
    expect(container.contains(button)).toBe(true);
    expect(
      screen.getByRole('form', { name: 'Host form' }).contains(container)
    ).toBe(false);
    fireEvent.click(button);
    expect(button).toHaveTextContent('Floating 2');

    await close(overlays, host);

    expect(container.parentNode).toBe(document.body);
    expect(screen.getByRole('button', { name: 'Floating 2' })).toBe(button);
  });

  it('hosts an overlay opened after the host', async () => {
    const overlays = setup();
    await open(overlays, 'host');
    expect(slot().childNodes).toHaveLength(0);
    await open(overlays, 'floating', { stackingBehavior: 'stack' });

    expect(slot().lastChild).toBe(containerOf(overlays));
    expect(slot().contains(screen.getByTestId('Floating'))).toBe(true);
  });

  it('releases while the host is covered and hosts again when it is shown', async () => {
    const overlays = setup();
    await open(overlays, 'floating');
    const host = await open(overlays, 'host');
    const container = containerOf(overlays);

    const plain = await open(overlays, 'plain');
    expect(overlays.getInstance(host)!.visible).toBe(false);
    expect(container.parentNode).toBe(document.body);

    await close(overlays, plain);
    expect(slot().lastChild).toBe(container);

    await act(async () => overlays.hide(host));
    expect(container.parentNode).toBe(document.body);
  });

  it('rejects hosting the container inside an overlay rendered in it', async () => {
    const overlays = setup();
    const self = await open(overlays, 'selfHosting');
    const container = containerOf(overlays);
    const selfSlot = screen.getByTestId('self-hosting-slot');
    expect(container.contains(selfSlot)).toBe(true);
    expect(container.parentNode).toBe(document.body);

    const host = await open(overlays, 'host');
    expect(slot().lastChild).toBe(container);

    await close(overlays, host);
    expect(container.parentNode).toBe(document.body);

    await close(overlays, self);
    expect(container.parentNode).toBe(document.body);
    await open(overlays, 'host', { label: 'Second' });
    expect(slot('Second').lastChild).toBe(container);
  });
});

describe('StayVisibleOverlays release', () => {
  function setup(children?: ReactNode) {
    const overlays = makeManager();
    const result = render(
      <>
        <OverlayManager manager={overlays} defaultExitDuration={null} />
        {children}
      </>
    );
    return { overlays, ...result };
  }

  it('moves hosted overlays out when the host starts its exit', async () => {
    const { overlays } = setup();
    await open(overlays, 'floating');
    const host = await open(overlays, 'host');
    const container = containerOf(overlays);
    const hostSlot = slot();

    await close(overlays, host);

    expect(overlays.getInstance(host)!.isClosing).toBe(true);
    expect(hostSlot.isConnected).toBe(true);
    expect(container.parentNode).toBe(document.body);
  });

  it('releases on the first commit with active set to false', async () => {
    const { overlays } = setup();
    await open(overlays, 'floating');
    const host = await open(overlays, 'host');
    const container = containerOf(overlays);

    await act(async () => overlays.update(host, { active: false }));
    expect(container.parentNode).toBe(document.body);

    await act(async () => overlays.update(host, { active: true }));
    expect(slot().lastChild).toBe(container);
  });

  it('releases before an unmounting host leaves the document', async () => {
    const overlays = makeManager();
    const container = getStayVisibleContainer(overlays)!.element!;
    function App({ withHost }: { withHost: boolean }) {
      return withHost ? (
        <section data-testid="section">
          <StayVisibleOverlays manager={overlays} data-slot="" />
        </section>
      ) : null;
    }
    const { rerender } = render(<App withHost />);
    const section = screen.getByTestId('section');
    expect(section.querySelector('[data-slot]')!.lastChild).toBe(container);

    const observer = new MutationObserver(() => {});
    observer.observe(document.body, { childList: true, subtree: true });
    rerender(<App withHost={false} />);
    const records = observer.takeRecords();
    observer.disconnect();

    const containerBack = records.findIndex((r) =>
      Array.from(r.addedNodes).includes(container)
    );
    const sectionGone = records.findIndex((r) =>
      Array.from(r.removedNodes).includes(section)
    );
    expect(containerBack).toBeGreaterThanOrEqual(0);
    expect(sectionGone).toBeGreaterThan(containerBack);
    expect(container.parentNode).toBe(document.body);
  });

  it('does not throw when the host element left the document first', async () => {
    const overlays = makeManager();
    const container = getStayVisibleContainer(overlays)!.element!;

    function App({ withHost }: { withHost: boolean }) {
      return withHost ? (
        <div>
          <section data-testid="section">
            <StayVisibleOverlays manager={overlays} />
          </section>
        </div>
      ) : null;
    }
    const { rerender } = render(<App withHost />);
    const section = screen.getByTestId('section');
    expect(section.contains(container)).toBe(true);
    section.remove();

    expect(() => rerender(<App withHost={false} />)).not.toThrow();
    expect(container.parentNode).toBe(document.body);
  });

  it('restores the previous connected host when the latest host stops', async () => {
    const overlays = makeManager();
    const container = getStayVisibleContainer(overlays)!.element!;

    function App({ a, b }: { a: boolean; b: boolean }) {
      return (
        <>
          <StayVisibleOverlays manager={overlays} active={a} data-testid="a" />
          <StayVisibleOverlays manager={overlays} active={b} data-testid="b" />
        </>
      );
    }
    const { rerender } = render(<App a b={false} />);
    expect(screen.getByTestId('a').lastChild).toBe(container);

    rerender(<App a b />);
    expect(screen.getByTestId('b').lastChild).toBe(container);

    rerender(<App a b={false} />);
    expect(screen.getByTestId('a').lastChild).toBe(container);

    rerender(<App a={false} b={false} />);
    expect(container.parentNode).toBe(document.body);
  });

  it('keeps focus in a hosted overlay when the container moves without moveBefore', async () => {
    const { overlays } = setup();
    await open(overlays, 'floating');
    const input = screen.getByRole('textbox', { name: 'Floating input' });
    input.focus();

    await open(overlays, 'host', { stackingBehavior: 'stack' });
    expect(slot().contains(input)).toBe(true);
    expect(document.activeElement).toBe(input);
  });
});

describe('StayVisibleOverlays outside a managed overlay', () => {
  it('hosts with a manager prop and passes className, style, id and data attributes', async () => {
    const overlays = makeManager();
    render(
      <>
        <OverlayManager manager={overlays} />
        <StayVisibleOverlays
          manager={overlays}
          className="slot"
          id="slot-id"
          style={{ outline: '1px solid' }}
          data-testid="slot"
          data-kind="panel"
        />
      </>
    );
    await open(overlays, 'floating');

    const element = screen.getByTestId('slot');
    expect(element.lastChild).toBe(containerOf(overlays));
    expect(element).toHaveClass('slot');
    expect(element.id).toBe('slot-id');
    expect(element.dataset.kind).toBe('panel');
    expect(element.style.display).toBe('contents');
    expect(element.style.outline).toBe('1px solid');
  });

  it('does nothing and warns in development without a manager', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(<StayVisibleOverlays data-testid="slot" />);

    expect(screen.getByTestId('slot').childNodes).toHaveLength(0);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('needs a `manager` prop')
    );
  });

  it('does not warn in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    render(<StayVisibleOverlays />);

    expect(warn).not.toHaveBeenCalled();
  });

  it('lets a manager prop host another manager inside a managed overlay, gated by that overlay', async () => {
    const overlays = makeManager();
    const other = makeManager();
    const OtherHost = defineOverlay<object, void>(() => (
      <div role="dialog" aria-label="Other host">
        <StayVisibleOverlays manager={other} data-testid="other slot" />
      </div>
    ));
    render(
      <>
        <OverlayManager manager={overlays} defaultExitDuration={null} />
        <OverlayManager manager={other} />
      </>
    );
    await open(other, 'floating');
    const host = await open(overlays, OtherHost);

    expect(screen.getByTestId('other slot').lastChild).toBe(containerOf(other));

    await close(overlays, host);
    expect(containerOf(other).parentNode).toBe(document.body);
  });
});

describe('OverlayItem exit with hosted stay-visible overlays', () => {
  it('does not end the host exit on transitionend or animationend from a hosted overlay', async () => {
    const overlays = makeManager();
    const other = makeManager();
    const onHostTransitionEnd = vi.fn();
    const Host = defineOverlay<object, void>(() => (
      <div
        role="dialog"
        aria-label="Host"
        data-testid="host-content"
        onTransitionEnd={onHostTransitionEnd}
      />
    ));
    render(
      <>
        <OverlayManager manager={overlays} defaultExitDuration={null} />
        <OverlayManager manager={other} />
      </>
    );
    await open(other, 'floating');
    const host = await open(overlays, Host);
    // Keeps the hosted overlay in the host after its exit starts, which
    // StayVisibleOverlays itself never does.
    getStayVisibleContainer(other)!.mountIn(screen.getByTestId('host-content'));
    await close(overlays, host);

    const hosted = screen.getByTestId('Floating');
    await act(async () => {
      fireEvent.transitionEnd(hosted);
      fireEvent.animationEnd(hosted);
    });

    // React dispatched it along the host tree, but the host stays
    expect(onHostTransitionEnd).toHaveBeenCalledTimes(1);
    expect(overlays.isOpen(host)).toBe(true);

    await act(async () => {
      fireEvent.transitionEnd(screen.getByTestId('host-content'));
    });
    expect(overlays.isOpen(host)).toBe(false);
  });

  it('does not end the host exit from a hosted overlay of the same manager', async () => {
    const overlays = makeManager();
    render(<OverlayManager manager={overlays} defaultExitDuration={null} />);
    const floating = await open(overlays, 'floating');
    const host = await open(overlays, 'host');
    await close(overlays, host);

    await act(async () => {
      fireEvent.transitionEnd(screen.getByTestId('Floating'));
    });
    expect(overlays.isOpen(host)).toBe(true);
    expect(overlays.isOpen(floating)).toBe(true);

    await act(async () => {
      fireEvent.transitionEnd(
        screen.getByRole('dialog', { name: 'Host', hidden: true })
      );
    });
    expect(overlays.isOpen(host)).toBe(false);
    expect(overlays.isOpen(floating)).toBe(true);
  });

  it("ends a stay-visible overlay's own exit from its own content", async () => {
    const overlays = makeManager();
    render(<OverlayManager manager={overlays} defaultExitDuration={null} />);
    const floating = await open(overlays, 'floating');
    await close(overlays, floating);

    await act(async () => {
      fireEvent.transitionEnd(screen.getByTestId('Floating'));
    });
    expect(overlays.isOpen(floating)).toBe(false);
  });
});

describe('stay-visible container layering at home', () => {
  it('keeps per-instance z-index steps of overlays in and out of the container', async () => {
    const overlays = makeManager();
    render(
      <OverlayManager
        manager={overlays}
        zIndexBase={10}
        zIndexStrategy="visible"
      />
    );
    await open(overlays, 'plain', { stackingBehavior: 'stack' });
    await open(overlays, 'floating', { stackingBehavior: 'stack' });
    await open(overlays, 'plain', { stackingBehavior: 'stack' });

    const [first, second] = screen.getAllByRole('dialog', { name: 'Plain' });
    const floating = screen.getByTestId('Floating').parentElement!;
    expect(first.parentElement!.style.zIndex).toBe('10');
    expect(floating.style.zIndex).toBe('11');
    expect(second.parentElement!.style.zIndex).toBe('12');
    expect(floating.style.pointerEvents).toBe('none');
    expect(floating.parentElement).toBe(containerOf(overlays));
    expect(first.parentElement!.parentElement).toBe(document.body);
  });

  it('creates no container for apps without stay-visible overlays', async () => {
    const overlays = makeManager();
    render(
      <>
        <OverlayManager manager={overlays} />
      </>
    );
    await open(overlays, 'plain');
    await open(overlays, 'host');

    expect(
      document.querySelector(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)
    ).toBeNull();
    expect(slot().childNodes).toHaveLength(0);
  });
});

describe('stay-visible container of a manager that is no longer rendered', () => {
  it('leaves the document once it is empty and returns on the next open', async () => {
    const manager = makeManager();
    const view = render(<OverlayManager manager={manager} />);
    await act(async () => {
      manager.open('floating', { exitDuration: 0 });
    });
    const container = getStayVisibleContainer(manager)!.element!;
    expect(container.isConnected).toBe(true);

    await act(async () => {
      manager.closeAll();
    });
    view.unmount();
    expect(container.isConnected).toBe(false);

    render(<OverlayManager manager={manager} />);
    await act(async () => {
      manager.open('floating', { exitDuration: 0 });
    });
    expect(container.isConnected).toBe(true);
    expect(screen.getByTestId('Floating')).toBeTruthy();
  });
});

describe('StayVisibleOverlays and React event dispatch', () => {
  // React listens on every portal container. When the stay-visible container
  // is inside the DOM of another portal, the native click is dispatched once
  // from the container (along the overlay's React tree) and once more from
  // the outer portal container, starting at the React element that hosts the
  // container. Shared ancestors of OverlayManager and the host see the click
  // twice. This pins the behaviour of the installed React so a change is
  // noticed.
  it('dispatches a hosted click to the overlay tree and again to the host tree', async () => {
    const overlays = makeManager();
    const onSharedClick = vi.fn();
    const onManagerClick = vi.fn();
    const onDialogClick = vi.fn();

    function PortalDialog() {
      return createPortal(
        <div role="dialog" aria-label="Portal dialog">
          <StayVisibleOverlays manager={overlays} />
        </div>,
        document.body
      );
    }

    render(
      <div onClick={onSharedClick}>
        <div onClick={onManagerClick}>
          <OverlayManager manager={overlays} />
        </div>
        <div onClick={onDialogClick}>
          <PortalDialog />
        </div>
      </div>
    );
    await open(overlays, 'floating');
    expect(
      screen
        .getByRole('dialog', { name: 'Portal dialog' })
        .contains(containerOf(overlays))
    ).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Floating 0' }));

    expect(
      screen.getByRole('button', { name: 'Floating 1' })
    ).toBeInTheDocument();
    expect(onManagerClick).toHaveBeenCalledTimes(1);
    expect(onDialogClick).toHaveBeenCalledTimes(1);
    expect(onSharedClick).toHaveBeenCalledTimes(2);
  });
});

describe('StayVisibleOverlays with server rendering', () => {
  it('touches no DOM during server render and hydrates before hosting on the client', async () => {
    const overlays = makeManager();
    const app = (
      <>
        <OverlayManager manager={overlays} />
        <section>
          <StayVisibleOverlays manager={overlays} data-testid="ssr slot" />
        </section>
      </>
    );
    const appendChild = vi.spyOn(Node.prototype, 'appendChild');

    const html = renderToString(app);

    expect(appendChild).not.toHaveBeenCalled();
    appendChild.mockRestore();
    expect(
      document.querySelector(`[${STAY_VISIBLE_OVERLAYS_ATTRIBUTE}]`)
    ).toBeNull();

    const root = document.body.appendChild(document.createElement('div'));
    root.innerHTML = html;
    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, 'error');
    let hydrated: Root | undefined;
    try {
      await act(async () => {
        hydrated = hydrateRoot(root, app, { onRecoverableError });
      });
      expect(onRecoverableError).not.toHaveBeenCalled();
      expect(consoleError).not.toHaveBeenCalled();
      const ssrSlot = screen.getByTestId('ssr slot');
      expect(ssrSlot.childNodes).toHaveLength(0);

      let firstParent: Node | null | undefined;
      const Probe = defineOverlay<object, void>(
        () => (
          <div
            data-testid="probe"
            ref={(node) => {
              firstParent ??= node?.parentElement?.parentNode;
            }}
          />
        ),
        { stayVisibleWhenCovered: true }
      );
      await open(overlays, Probe);
      const container = containerOf(overlays);
      expect(firstParent).toBe(container);
      expect(ssrSlot.lastChild).toBe(container);

      await open(overlays, Probe);
      expect(containerOf(overlays)).toBe(container);
    } finally {
      if (hydrated) act(() => hydrated!.unmount());
      root.remove();
    }
  });
});
