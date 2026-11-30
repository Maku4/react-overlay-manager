import { ComponentType } from 'react';
import type { OverlayManagerCore } from '../manager/OverlayManagerCore';

/* ---------------------------------------------------------------- *\
 *  Core Primitives
\* ---------------------------------------------------------------- */

/**
 * A branded type for overlay IDs to ensure type safety.
 * @example 'overlay_123'
 */
export type OverlayId = string & { readonly __brand: 'OverlayId' };

/**
 * A Promise that includes the ID of the overlay it's associated with.
 * @template T The result type of the promise.
 */
export interface PromiseWithId<T> extends Promise<T> {
  id: OverlayId;
}

export interface OverlayManagerBase {
  /**
   * Opens an overlay component. The promise resolves with the value passed to
   * `close(result)`, or `undefined` when the overlay closes without a result.
   */
  open<P, R>(
    component: OverlayComponent<P, R>,
    options: OpenOptions<P>
  ): PromiseWithId<WithCancellation<R>>;
  /**
   * Narrow this manager to a typed `OverlayManagerCore` with a known registry.
   * This is a purely type-level helper and has no runtime cost.
   */
  as<TReg extends OverlayRegistry>(): OverlayManagerCore<TReg>;
}

/**
 * Props that are automatically injected into every overlay component by the manager.
 * @template TResult The type of the result that the overlay's `close` function will resolve with.
 */
export interface InjectedOverlayProps<TResult = unknown> {
  /** The unique ID of the overlay instance. */
  id: OverlayId;
  /** Whether the overlay is currently visible. Use this to trigger animations. */
  visible: boolean;
  /** A function to hide the overlay without destroying it. The overlay remains in the DOM. */
  hide: () => void;
  /**
   * Closes the overlay and resolves its `open()` promise with `result`, or with
   * `undefined` when called without one. This initiates the removal process.
   */
  close: (result?: TResult) => void;
  /**
   * A callback to signal that the exit animation has completed.
   * Required for manual removal when not using `exitDuration`.
   */
  onExitComplete: () => void;
  manager: OverlayManagerBase;
}

/**
 * The base type for any component that can be used as an overlay.
 * It's a React component that accepts its own props plus the `InjectedOverlayProps`.
 * @template P The component's own props.
 * @template R The result type the component's `close` function will resolve with.
 */
export type OverlayComponent<P = object, R = void> = ComponentType<
  P & InjectedOverlayProps<R>
>;

/* ---------------------------------------------------------------- *\
 *  Type Helpers
\* ---------------------------------------------------------------- */

/**
 * Defines the stacking behavior when a new overlay is opened.
 * - `stack`: New overlays are rendered on top, previous ones remain visible. (e.g., for toasts)
 * - `hide-previous`: A new overlay hides the nearest overlay below it that is not
 *   closing and was not opened with `stayVisibleWhenCovered`. (e.g., for modals)
 */
export type StackingBehavior = 'stack' | 'hide-previous';

/**
 * Extracts the user-defined props from an `OverlayComponent`,
 * excluding the automatically `InjectedOverlayProps`.
 * @template T The `OverlayComponent` type.
 */
export type ComponentProps<T> =
  T extends OverlayComponent<infer P, infer R>
    ? Omit<P, keyof InjectedOverlayProps<R>>
    : never;

/**
 * Adds `undefined` for an overlay closed without a result. Types that already
 * accept `undefined`, such as `void` and `unknown`, stay unchanged.
 * @internal
 */
type WithCancellation<R> = [undefined] extends [R] ? R : R | undefined;

/**
 * The value an `open()` promise for this component resolves with: the result
 * passed to `close(result)`, or `undefined` when the overlay closes without
 * one, for example through `close()` or `closeAll()`.
 * @template T The `OverlayComponent` type.
 */
export type OverlayResult<T> =
  T extends ComponentType<infer P>
    ? P extends InjectedOverlayProps<infer R>
      ? WithCancellation<R>
      : // A `never` result infers nothing, but close() still resolves undefined
        P extends InjectedOverlayProps<never>
        ? undefined
        : never
    : never;

/**
 * A helper type that "flattens" an object type to improve IntelliSense.
 * @internal
 */
type Prettify<T> = {
  [K in keyof T]: T[K];
} & {};

/**
 * The manager options accepted by `manager.open()` next to the component's
 * own props.
 */
interface ManagerOpenOptions {
  id?: OverlayId;
  exitDuration?: number | null;
  /**
   * Custom portal target for this specific overlay. Overrides the manager's
   * default. Passing it, including `null`, also keeps a
   * `stayVisibleWhenCovered` overlay out of the stay-visible container, so it
   * stays in this element and never moves into `<StayVisibleOverlays />`.
   */
  portalTarget?: HTMLElement | null;
  /** Overrides the global stacking behavior for this specific overlay. */
  stackingBehavior?: StackingBehavior;
  /**
   * Keeps this overlay visible when a later overlay opens with
   * `'hide-previous'`. That overlay hides the nearest overlay below it that
   * is not closing and was not opened with this option, or nothing. `hide()`,
   * `close()` and `closeAll()` still apply.
   *
   * Unless overridden, `true` also:
   * - sets `containerPointerEvents` to `'none'`;
   * - renders the overlay into the manager's stay-visible container instead
   *   of the default portal target. That container moves into the latest
   *   active `<StayVisibleOverlays />`, so the overlay paints inside a later
   *   modal dialog without remounting. Pass `portalTarget` to opt out.
   *
   * The choice of portal target is fixed when the overlay opens.
   * @default false
   */
  stayVisibleWhenCovered?: boolean;
  /**
   * `pointer-events` of the full-viewport container the manager renders
   * around this overlay while it is visible. With `'none'` the page under
   * the container stays clickable, and the overlay opts its own interactive
   * elements back in with `pointer-events: auto`.
   * @default 'none' with `stayVisibleWhenCovered: true`, otherwise 'auto'
   */
  containerPointerEvents?: ContainerPointerEvents;
}

/**
 * Defines the options for the `manager.open()` method by merging component props
 * with manager-specific options. The optionality of this entire argument is
 * determined by the `open()` method signature itself.
 *
 * @template P The component's props type (`ComponentProps<T>`).
 */
export type OpenOptions<P> = Prettify<P & ManagerOpenOptions>;

/**
 * Default open options of one overlay component, passed as the second
 * argument of `defineOverlay()`: every manager option of `open()` except
 * `id`.
 *
 * `open()` options win over these defaults, and these defaults win over the
 * manager's defaults. An option set to `undefined` counts as omitted; `null`
 * and `false` are values.
 */
export type OverlayDefaultOptions = Prettify<Omit<ManagerOpenOptions, 'id'>>;

/**
 * `pointer-events` value for the container of a visible overlay.
 */
export type ContainerPointerEvents = 'auto' | 'none';

/**
 * How `<OverlayManager>` numbers overlay containers.
 * - `'stack-index'`: `zIndexBase` plus the overlay's position in the stack.
 *   Hidden overlays count.
 * - `'visible'`: `zIndexBase` plus the number of visible or closing overlays
 *   below it. Hidden overlays take no step.
 */
export type ZIndexStrategy = 'stack-index' | 'visible';

/**
 * A map of string keys to `OverlayComponent`s, defining the overlay registry.
 */
export type OverlayRegistry = Record<
  string | number | symbol,
  OverlayComponent<any, any>
>;

/* ---------------------------------------------------------------- *\
 *  Store & Instance Shapes
\* ---------------------------------------------------------------- */

/**
 * Represents a single, active overlay instance within the manager's state.
 * @template P The component's own props.
 * @template R The component's result type.
 */
export interface OverlayInstance<
  P = object,
  R = unknown,
  TRegistry extends OverlayRegistry = any,
> {
  id: OverlayId;
  component: OverlayComponent<P, R>;
  props: P;
  visible: boolean;
  isClosing: boolean;
  hide: () => void;
  close: (result?: R) => void;
  onExitComplete: () => void;
  /** The DOM element where the overlay is rendered. */
  portalTarget: HTMLElement | null;
  /** The stacking behavior used for this specific overlay instance. */
  stackingBehavior: StackingBehavior;
  /** Whether a later `'hide-previous'` overlay leaves this one visible. */
  stayVisibleWhenCovered: boolean;
  /** `pointer-events` of the overlay's container while it is visible. */
  containerPointerEvents: ContainerPointerEvents;
  manager: OverlayManagerCore<TRegistry>;
}

/**
 * Represents the complete state of the overlay manager.
 * @template TReg The application's `OverlayRegistry`.
 */
export interface OverlayState<TReg extends OverlayRegistry = OverlayRegistry> {
  instances: Map<OverlayId, AnyOverlayInstance<TReg>>;
  overlayStack: OverlayId[];
}

/**
 * A typed `OverlayInstance` that is tied to a key in the `OverlayRegistry`.
 * It includes a `key` property.
 * @template TReg The application's `OverlayRegistry`.
 * @template K The key within the `OverlayRegistry`.
 */
export type RegistryInstance<
  TReg extends OverlayRegistry,
  K extends keyof TReg,
> = OverlayInstance<ComponentProps<TReg[K]>, OverlayResult<TReg[K]>> & {
  key: K;
};

/**
 * A union of all possible `OverlayInstance` types, whether from the registry or opened directly.
 * @template TReg The application's `OverlayRegistry`.
 */
export type AnyOverlayInstance<TReg extends OverlayRegistry> =
  RegistryInstance<TReg, keyof TReg> | OverlayInstance<any, any>;

/**
 * Helper type to resolve the actual component type from the input
 * @template T The input type (key or component).
 * @template TRegistry The application's `OverlayRegistry`.
 */
export type ResolveComponent<
  T,
  TRegistry extends OverlayRegistry,
> = T extends keyof TRegistry ? TRegistry[T] : T;
