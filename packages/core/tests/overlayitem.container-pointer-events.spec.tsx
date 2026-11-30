import { StrictMode } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { OverlayManager } from '../src/components/OverlayManager';
import { createOverlayManager } from '../src/createOverlayManager';
import { defineOverlay } from '../src/defineOverlay';
import type {
  ContainerPointerEvents,
  OverlayComponent,
  OverlayId,
} from '../src/types';

type P = { label: string };

const Panel: OverlayComponent<P, void> = defineOverlay<P, void>(
  ({ label, ...rest }) => (
    <div
      data-testid={`panel-${label}`}
      data-received={Object.keys(rest).sort().join(',')}
    />
  )
);

function setup(strict = false) {
  const overlays = createOverlayManager({ panel: Panel });
  const tree = <OverlayManager manager={overlays} defaultExitDuration={null} />;
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
  const container = (label: string) =>
    screen.getByTestId(`panel-${label}`).parentElement as HTMLElement;
  const open = async (
    label: string,
    containerPointerEvents?: ContainerPointerEvents
  ) => {
    let id!: OverlayId;
    await act(async () => {
      id = overlays.open('panel', {
        label,
        ...(containerPointerEvents ? { containerPointerEvents } : {}),
      }).id;
    });
    return id;
  };
  return { overlays, container, open };
}

describe.each([
  { mode: 'default', strict: false },
  { mode: 'StrictMode', strict: true },
])('OverlayItem - containerPointerEvents ($mode)', ({ strict }) => {
  it("keeps today's container behavior by default", async () => {
    const { overlays, container, open } = setup(strict);
    const id = await open('a');

    expect(container('a').style.pointerEvents).toBe('auto');
    expect(overlays.getInstance(id)!.containerPointerEvents).toBe('auto');
  });

  it("lets clicks through a visible container with 'none'", async () => {
    const { container, open } = setup(strict);
    await open('a', 'none');

    expect(container('a').style.pointerEvents).toBe('none');
    expect(container('a').style.position).toBe('fixed');
    expect(container('a')).toHaveAttribute('aria-hidden', 'false');
  });

  it('does not pass the option to the component', async () => {
    const { open } = setup(strict);
    await open('a', 'none');

    expect(screen.getByTestId('panel-a').dataset.received).toBe(
      'close,hide,id,manager,onExitComplete,visible'
    );
  });

  it.each<ContainerPointerEvents>(['auto', 'none'])(
    "uses 'none' while hidden and exiting with %s",
    async (value) => {
      const { overlays, container, open } = setup(strict);
      const id = await open('a', value);

      await act(async () => overlays.hide(id));
      expect(container('a').style.pointerEvents).toBe('none');
      expect(container('a')).toHaveAttribute('aria-hidden', 'true');

      await act(async () => overlays.show(id));
      expect(container('a').style.pointerEvents).toBe(value);

      await act(async () => overlays.getInstance(id)!.close());
      expect(container('a').style.pointerEvents).toBe('none');
      expect(container('a')).toHaveAttribute('aria-hidden', 'true');
    }
  );
});
