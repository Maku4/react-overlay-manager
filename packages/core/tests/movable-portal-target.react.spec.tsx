import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  createMovablePortalTarget,
  createOverlayManager,
  defineOverlay,
  OverlayManager,
  type MovablePortalTarget,
} from '../src';

const Counter = defineOverlay<object, void>(() => {
  const [count, setCount] = useState(0);
  return (
    <button type="button" onClick={() => setCount((c) => c + 1)}>
      Count {count}
    </button>
  );
});

const UntypedButton = defineOverlay<object, void>(() => (
  <button>Hosted button</button>
));

function MountTarget({
  target,
  host,
}: {
  target: MovablePortalTarget;
  host: Element | null;
}) {
  useLayoutEffect(() => {
    if (!host) return;
    return target.mountIn(host);
  }, [target, host]);
  return null;
}

/** A modal-like element rendered through its own portal into document.body. */
function PortalDialog({
  target,
  children,
}: {
  target: MovablePortalTarget;
  children?: ReactNode;
}) {
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  return createPortal(
    <div role="dialog" aria-label="Host dialog" ref={setDialog}>
      {children}
      <MountTarget target={target} host={dialog} />
    </div>,
    document.body
  );
}

const targets: MovablePortalTarget[] = [];

function newTarget(): MovablePortalTarget {
  const target = createMovablePortalTarget();
  targets.push(target);
  return target;
}

afterEach(() => {
  targets.splice(0).forEach((target) => target.element?.remove());
});

describe('createMovablePortalTarget with OverlayManager', () => {
  it('keeps the overlay DOM node and state when the target moves', async () => {
    const overlays = createOverlayManager({ counter: Counter });
    const target = newTarget();

    function App({ withDialog }: { withDialog: boolean }) {
      return (
        <StrictMode>
          <OverlayManager manager={overlays} />
          {withDialog && <PortalDialog target={target} />}
        </StrictMode>
      );
    }

    const { rerender } = render(<App withDialog={false} />);
    await act(async () => {
      overlays.open('counter', {
        portalTarget: target.element,
        stayVisibleWhenCovered: true,
      });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Count 0' }));
    const button = screen.getByRole('button', { name: 'Count 1' });

    rerender(<App withDialog />);
    const dialog = screen.getByRole('dialog', { name: 'Host dialog' });
    expect(dialog.lastChild).toBe(target.element);
    expect(dialog.contains(button)).toBe(true);
    fireEvent.click(button);
    expect(button).toHaveTextContent('Count 2');

    rerender(<App withDialog={false} />);
    expect(document.body.contains(target.element)).toBe(true);
    expect(target.element!.parentNode).toBe(document.body);
    expect(screen.getByRole('button', { name: 'Count 2' })).toBe(button);
  });

  it('returns the target home when the host unmounts before a ref-keyed release', async () => {
    const overlays = createOverlayManager({ counter: Counter });
    const target = newTarget();

    function Host() {
      const [host, setHost] = useState<HTMLElement | null>(null);
      return (
        <section ref={setHost}>
          <MountTarget target={target} host={host} />
        </section>
      );
    }

    const { rerender } = render(
      <>
        <OverlayManager manager={overlays} />
        <Host />
      </>
    );
    await act(async () => {
      overlays.open('counter', { portalTarget: target.element });
    });
    const button = screen.getByRole('button', { name: 'Count 0' });
    expect(target.element!.parentElement!.tagName).toBe('SECTION');

    rerender(
      <>
        <OverlayManager manager={overlays} />
      </>
    );

    expect(target.element!.parentNode).toBe(document.body);
    expect(screen.getByRole('button', { name: 'Count 0' })).toBe(button);
  });

  // React listens on every portal container. When the target is inside the
  // DOM of another portal, the native click is dispatched once from the
  // target (along the overlay's React tree) and once more from the outer
  // portal container, starting at the React element that hosts the target.
  // Shared ancestors of OverlayManager and the host see the click twice.
  // This pins the behaviour of the installed React so a change is noticed.
  it('dispatches a hosted click to the overlay tree and again to the host tree', async () => {
    const overlays = createOverlayManager({ counter: Counter });
    const target = newTarget();
    const onSharedClick = vi.fn();
    const onManagerClick = vi.fn();
    const onDialogClick = vi.fn();

    render(
      <div onClick={onSharedClick}>
        <div onClick={onManagerClick}>
          <OverlayManager manager={overlays} />
        </div>
        <div onClick={onDialogClick}>
          <PortalDialog target={target} />
        </div>
      </div>
    );
    await act(async () => {
      overlays.open('counter', { portalTarget: target.element });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Count 0' }));

    expect(screen.getByRole('button', { name: 'Count 1' })).toBeInTheDocument();
    expect(onManagerClick).toHaveBeenCalledTimes(1);
    expect(onDialogClick).toHaveBeenCalledTimes(1);
    expect(onSharedClick).toHaveBeenCalledTimes(2);
  });

  it('lets an untyped button in the hosted overlay submit a form that contains the target', async () => {
    const overlays = createOverlayManager({ hosted: UntypedButton });
    const target = newTarget();
    const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());

    function FormHost({ hostInsideForm }: { hostInsideForm: boolean }) {
      const [form, setForm] = useState<HTMLFormElement | null>(null);
      const [dialog, setDialog] = useState<HTMLDivElement | null>(null);
      useLayoutEffect(() => {
        form?.addEventListener('submit', onSubmit);
        return () => form?.removeEventListener('submit', onSubmit);
      }, [form]);
      return (
        <div role="dialog" ref={setDialog}>
          <form aria-label="Dialog form" ref={setForm}>
            <input name="field" />
          </form>
          <MountTarget target={target} host={hostInsideForm ? form : dialog} />
        </div>
      );
    }

    const { rerender } = render(
      <>
        <OverlayManager manager={overlays} />
        <FormHost hostInsideForm />
      </>
    );
    await act(async () => {
      overlays.open('hosted', { portalTarget: target.element });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Hosted button' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);

    rerender(
      <>
        <OverlayManager manager={overlays} />
        <FormHost hostInsideForm={false} />
      </>
    );
    expect(screen.getByRole('dialog').lastChild).toBe(target.element);

    fireEvent.click(screen.getByRole('button', { name: 'Hosted button' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
