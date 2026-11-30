import type { OverlayDefaultOptions } from './types';

const defaultsByComponent = new WeakMap<object, OverlayDefaultOptions>();

/** @internal */
export function setOverlayDefaults(
  component: object,
  defaults: OverlayDefaultOptions
): void {
  const copy: OverlayDefaultOptions & { id?: unknown } = { ...defaults };
  delete copy.id;
  defaultsByComponent.set(component, copy);
}

/** @internal */
export function getOverlayDefaults(
  component: unknown
): OverlayDefaultOptions | undefined {
  return component !== null &&
    (typeof component === 'object' || typeof component === 'function')
    ? defaultsByComponent.get(component)
    : undefined;
}
