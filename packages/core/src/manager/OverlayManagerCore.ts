import type {
  AnyOverlayInstance,
  ComponentProps,
  OpenOptions,
  OverlayComponent,
  OverlayId,
  OverlayInstance,
  OverlayRegistry,
  OverlayResult,
  OverlayState,
  PromiseWithId,
  RegistryInstance,
  ResolveComponent,
  StackingBehavior,
} from '../types';
import { getOverlayDefaults } from '../overlayDefaults';
import {
  getStayVisibleContainer,
  settleStayVisibleContainer,
} from '../stayVisible/container';
import { OverlayAlreadyOpenError, OverlayNotFoundError } from '../utils/errors';
import type { ManagerEvent } from './events.types';

type Selector<TRegistry extends OverlayRegistry, TSelected> = (
  state: OverlayState<TRegistry>
) => TSelected;

type Subscription<TRegistry extends OverlayRegistry> = {
  selector: Selector<TRegistry, any>;
  callback: () => void;
  lastValue: any;
};

/**
 * Per-open bookkeeping. A new record is created every time an overlay is
 * opened, so its identity marks one generation of an ID. Instance objects in
 * state are cloned on show/hide/update and cannot serve that purpose.
 */
type Lifecycle = {
  promise: PromiseWithId<any>;
  closed: boolean;
  exitTimeout?: ReturnType<typeof setTimeout>;
  // React key for this generation, so a reopened ID remounts its component
  renderKey: string;
  // The overlay this generation hid by opening with 'hide-previous'. Passed
  // down to whatever that overlay covered when it closes.
  covers: OverlayId | null;
  // Set by hide() and cleared by show(), separate from being covered
  hiddenExplicitly: boolean;
  /** Counts visibility changes, so a pending event can tell it is stale. */
  visibilityChanges: number;
};

// Gives OverlayManager the render keys without adding them to the public class
const lifecyclesByManager = new WeakMap<object, Map<OverlayId, Lifecycle>>();

/**
 * Returns the React key for the current generation of an overlay ID.
 * @internal
 */
export function getOverlayRenderKey(
  manager: OverlayManagerCore<any>,
  id: OverlayId
): string {
  return lifecyclesByManager.get(manager)?.get(id)?.renderKey ?? id;
}

const MANAGER_OPTION_KEYS = [
  'exitDuration',
  'portalTarget',
  'stackingBehavior',
  'stayVisibleWhenCovered',
  'containerPointerEvents',
] as const;

/** Fills options omitted (or `undefined`) in `open()` from `defineOverlay()`. */
function withComponentDefaults(
  component: unknown,
  options: OpenOptions<any> | undefined
): OpenOptions<any> | undefined {
  const defaults = getOverlayDefaults(component);
  if (!defaults) return options;
  const merged: Record<string, unknown> = { ...options };
  for (const key of MANAGER_OPTION_KEYS) {
    if (merged[key] === undefined && defaults[key] !== undefined) {
      merged[key] = defaults[key];
    }
  }
  return merged as OpenOptions<any>;
}

/**
 * The internal, type-safe overlay manager implementation.
 * @internal
 */
export class OverlayManagerCore<TRegistry extends OverlayRegistry> {
  private state: OverlayState<TRegistry> = {
    instances: new Map(),
    overlayStack: [],
  };

  private listeners = new Set<(event: ManagerEvent<TRegistry>) => void>();
  private subscriptions = new Set<Subscription<TRegistry>>();
  private nextId = 0 as number;

  // Lifecycle of the current generation of each open ID
  private lifecycles = new Map<OverlayId, Lifecycle>();
  private nextGeneration = 0;

  public defaultExitDuration: number | null | undefined;

  /**
   * Global stacking behavior.
   * - 'hide-previous': opening a new overlay hides the nearest overlay below it
   *   that is not closing and not opened with `stayVisibleWhenCovered`. That overlay is
   *   shown again once nothing above it hides it any more.
   * - 'stack': overlays remain visible.
   * @default 'hide-previous'
   */
  public stackingBehavior: StackingBehavior = 'hide-previous';

  private portalTargetDefault: HTMLElement | null =
    typeof document !== 'undefined' ? document.body : null;

  /**
   * Default portal target for all overlays. Safely initialized
   * to `document.body` on the client. Can be overridden by the
   * <OverlayManager portalTarget={...}/> component or per `open()` call.
   * The stay-visible container returns here (or to `document.body` when this
   * is `null`) while no `<StayVisibleOverlays />` holds it.
   */
  public get defaultPortalTarget(): HTMLElement | null {
    return this.portalTargetDefault;
  }

  public set defaultPortalTarget(target: HTMLElement | null) {
    if (target === this.portalTargetDefault) return;
    this.portalTargetDefault = target;
    settleStayVisibleContainer(this);
  }

  public readonly registry: TRegistry;
  constructor(registry: TRegistry) {
    this.registry = registry;
    lifecyclesByManager.set(this, this.lifecycles);

    this.open = this.open.bind(this);
    this.hide = this.hide.bind(this);
    this.show = this.show.bind(this);
    this.update = this.update.bind(this);
    this.closeAll = this.closeAll.bind(this);
    this.getOpenCount = this.getOpenCount.bind(this);
    this.isOpen = this.isOpen.bind(this);
    this.getInstance = this.getInstance.bind(this);
    this.getInstancesByKey = this.getInstancesByKey.bind(this);
  }

  // --- Public API methods ---

  /**
   * Narrow this manager instance to a specific registry type for stronger typing in consumers.
   * This is a purely type-level assertion with no runtime cost.
   */
  public as<
    NewRegistry extends OverlayRegistry,
  >(): OverlayManagerCore<NewRegistry> {
    return this as unknown as OverlayManagerCore<NewRegistry>;
  }

  /**
   * Opens an overlay by its key in the registry or by passing the component directly.
   * This method uses conditional types to provide strict type-safety for the `options`
   * argument based on the first argument.
   *
   * @param keyOrComponent The key of the registered overlay or the component function itself.
   * @param options The props for the component, plus the optional manager options
   * `id`, `exitDuration`, `portalTarget`, `stackingBehavior`,
   * `stayVisibleWhenCovered` and `containerPointerEvents`. Omitted manager
   * options fall back to the component's `defineOverlay()` defaults, then to
   * the manager's defaults.
   * @returns A promise with an `id` property. It resolves with the value passed to
   * `close(result)`, or `undefined` when the overlay closes without a result.
   */
  public open<const T extends keyof TRegistry | OverlayComponent<any, any>>(
    keyOrComponent: T,
    ...args: object extends ComponentProps<ResolveComponent<T, TRegistry>>
      ? [options?: OpenOptions<ComponentProps<ResolveComponent<T, TRegistry>>>]
      : [options: OpenOptions<ComponentProps<ResolveComponent<T, TRegistry>>>]
  ): PromiseWithId<OverlayResult<ResolveComponent<T, TRegistry>>> {
    const options: OpenOptions<any> | undefined = args[0];
    const id = options?.id;

    // '' is a valid ID, so only null and undefined mean "no ID"
    if (id != null && this.state.instances.has(id)) {
      const instance = this.state.instances.get(id)!;

      const lifecycle = this.lifecycles.get(id)!;

      if (instance.visible) {
        throw new OverlayAlreadyOpenError(id);
      } else if (lifecycle.closed) {
        // The old promise has already resolved, so drop the exiting instance
        // and open a fresh one under the same ID. Starting over also covers a
        // REMOVE listener that reopened the ID in the meantime.
        this.remove(id);
        return this.open(keyOrComponent, ...args);
      } else {
        const newProps = this.stripInternalOptions(options);
        this.update(id, newProps);
        this.show(id);
        return lifecycle.promise;
      }
    }

    // Components are functions or objects (memo, forwardRef), so any property
    // key type, including symbols, 0 and '', is a registry lookup.
    if (
      typeof keyOrComponent === 'string' ||
      typeof keyOrComponent === 'number' ||
      typeof keyOrComponent === 'symbol'
    ) {
      const key = keyOrComponent as keyof TRegistry;
      const component = this.registry[key] as TRegistry[keyof TRegistry];
      return this._createAndAddInstance(
        component as OverlayComponent<any, any>,
        withComponentDefaults(component, options),
        key
      ) as any;
    }
    return this._createAndAddInstance(
      keyOrComponent as OverlayComponent<any, any>,
      withComponentDefaults(keyOrComponent, options)
    ) as any;
  }

  public hide(id: OverlayId) {
    if (!this.state.instances.has(id)) {
      return;
    }
    // A closing overlay is already hidden and waiting for removal
    const lifecycle = this.lifecycles.get(id);
    if (!lifecycle || lifecycle.closed) {
      return;
    }
    lifecycle.hiddenExplicitly = true;
    lifecycle.visibilityChanges += 1;
    const nextInstances = new Map(this.state.instances);
    const instance = nextInstances.get(id);
    if (instance) {
      const updated: AnyOverlayInstance<TRegistry> = {
        ...(instance as AnyOverlayInstance<TRegistry>),
        visible: false,
      };
      nextInstances.set(id, updated);
      this.state = {
        instances: nextInstances,
        overlayStack: this.state.overlayStack,
      };
    }
    this.notifyListeners({ type: 'HIDE', id });
  }

  public show(id: OverlayId) {
    if (!this.state.instances.has(id)) {
      throw new OverlayNotFoundError(id);
    }
    // Its promise has already resolved, so it cannot come back
    const lifecycle = this.lifecycles.get(id);
    if (!lifecycle || lifecycle.closed) {
      return;
    }
    lifecycle.hiddenExplicitly = false;
    lifecycle.visibilityChanges += 1;
    const nextInstances = new Map(this.state.instances);
    const instance = nextInstances.get(id);
    if (instance) {
      const updated: AnyOverlayInstance<TRegistry> = {
        ...(instance as AnyOverlayInstance<TRegistry>),
        visible: true,
      };
      nextInstances.set(id, updated);
      this.state = {
        instances: nextInstances,
        overlayStack: this.state.overlayStack,
      };
    }
    this.notifyListeners({ type: 'SHOW', id });
  }

  public update<P>(id: OverlayId, props: Partial<P>) {
    if (!this.state.instances.has(id)) {
      throw new OverlayNotFoundError(id);
    }
    const nextInstances = new Map(this.state.instances);
    const instance = nextInstances.get(id);
    if (instance) {
      const updated: AnyOverlayInstance<TRegistry> = {
        ...(instance as AnyOverlayInstance<TRegistry>),
        props: {
          ...(instance as AnyOverlayInstance<TRegistry>).props,
          ...props,
        },
      } as AnyOverlayInstance<TRegistry>;
      nextInstances.set(id, updated);
      this.state = {
        instances: nextInstances,
        overlayStack: this.state.overlayStack,
      };
    }
    this.notifyListeners({ type: 'UPDATE', id, props });
  }

  /**
   * Closes every overlay without a result, so each `open()` promise resolves
   * with `undefined`. Exit animations still run.
   */
  closeAll() {
    // Close the generations present now, bottom first. Each close then passes
    // the covers above it down to overlays that are already closing, so
    // nothing below is shown on the way.
    const instances = this.state.overlayStack
      .map((id) => this.state.instances.get(id))
      .filter((instance) => instance !== undefined);
    instances.forEach((instance) => instance.close());
  }

  getOpenCount(): number {
    return this.state.overlayStack.length;
  }

  isOpen(id: OverlayId): boolean {
    return this.state.instances.has(id);
  }

  getInstance(id: OverlayId): AnyOverlayInstance<TRegistry> | undefined {
    return this.state.instances.get(id);
  }

  getInstancesByKey<K extends keyof TRegistry>(
    key: K
  ): Array<RegistryInstance<TRegistry, K>> {
    const out: Array<RegistryInstance<TRegistry, K>> = [];
    for (const instance of this.state.instances.values()) {
      if (
        'key' in (instance as unknown as { key?: unknown }) &&
        (instance as RegistryInstance<TRegistry, K>).key === key
      ) {
        out.push(instance as RegistryInstance<TRegistry, K>);
      }
    }
    return out;
  }

  // --- React integration ---

  /**
   * Subscribes to all manager events. Used for simple listeners.
   * For React components, `subscribeWithSelector` is preferred for performance.
   */
  public subscribe = (listener: (event: ManagerEvent<TRegistry>) => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /**
   * Subscribes a callback to a selected slice of the state.
   * The callback is only invoked when the selected value changes.
   * This is the primary subscription method for `useOverlayStore`.
   */
  public subscribeWithSelector<TSelected>(
    selector: Selector<TRegistry, TSelected>,
    callback: () => void
  ): () => void {
    const subscription: Subscription<TRegistry> = {
      selector,
      callback,
      lastValue: selector(this.state),
    };

    this.subscriptions.add(subscription);

    return () => {
      this.subscriptions.delete(subscription);
    };
  }

  getState = () => this.state;

  // --- Private methods ---

  private _createAndAddInstance<P, R>(
    component: OverlayComponent<P, R>,
    options: OpenOptions<P> | undefined,
    key?: keyof TRegistry
  ): PromiseWithId<R> {
    const runtimeId = this.coerceOrCreateId(options?.id);

    // Determine stacking behavior for this open call (option overrides global)
    const behavior: StackingBehavior =
      (options as OpenOptions<unknown>)?.stackingBehavior ??
      this.stackingBehavior;

    const previousOverlayId =
      behavior === 'hide-previous' ? this.findCoverTarget() : null;

    const stayVisibleWhenCovered = options?.stayVisibleWhenCovered === true;
    let portalTarget: HTMLElement | null;
    if (options?.portalTarget !== undefined) {
      portalTarget = options.portalTarget;
    } else if (stayVisibleWhenCovered) {
      portalTarget = getStayVisibleContainer(this)?.element ?? null;
    } else {
      portalTarget = this.defaultPortalTarget;
    }
    const containerPointerEvents =
      options?.containerPointerEvents === 'none' ||
      (options?.containerPointerEvents === undefined && stayVisibleWhenCovered)
        ? 'none'
        : 'auto';

    let resolveFn!: (result: R) => void;
    const promise = new Promise<R>((resolve) => {
      resolveFn = resolve;
    });

    const promiseWithId = Object.assign(promise, { id: runtimeId });
    const lifecycle: Lifecycle = {
      promise: promiseWithId,
      closed: false,
      renderKey: String(this.nextGeneration++),
      covers: previousOverlayId,
      hiddenExplicitly: false,
      visibilityChanges: 0,
    };
    this.lifecycles.set(runtimeId, lifecycle);

    // Callbacks captured by this generation must not act on a later one
    const isCurrent = () => this.lifecycles.get(runtimeId) === lifecycle;

    const cleanProps = this.stripInternalOptions(options) as P;

    const instanceBase: OverlayInstance<P, R, TRegistry> = {
      id: runtimeId,
      component,
      props: { ...cleanProps, manager: this },
      visible: true,
      isClosing: false,
      portalTarget,
      stackingBehavior: behavior,
      stayVisibleWhenCovered,
      containerPointerEvents,
      manager: this,
      hide: () => {
        if (!isCurrent()) return;
        this.hide(runtimeId);
      },
      close: (result?: R) => {
        // Prevent duplicate close processing
        if (!isCurrent() || lifecycle.closed) return;

        lifecycle.closed = true;

        resolveFn(result as R);

        // Overlays that covered this one now cover what this one covered, so
        // nothing below is shown while an overlay above it is still open.
        const covered = lifecycle.covers;
        lifecycle.covers = null;
        for (const other of this.lifecycles.values()) {
          if (!other.closed && other.covers === runtimeId) {
            other.covers = covered;
          }
        }
        const previousOverlayIdToShow =
          covered !== null && this.shouldReveal(covered) ? covered : null;

        const shownLifecycle =
          previousOverlayIdToShow !== null
            ? this.lifecycles.get(previousOverlayIdToShow)
            : undefined;
        if (shownLifecycle) shownLifecycle.visibilityChanges += 1;
        const shownAtChange = shownLifecycle?.visibilityChanges;

        // Update visibility states atomically (hide current, show previous if needed)
        const nextInstances = new Map(this.state.instances);
        const instanceToClose = nextInstances.get(runtimeId);
        if (instanceToClose) {
          nextInstances.set(runtimeId, {
            ...(instanceToClose as AnyOverlayInstance<TRegistry>),
            visible: false,
            isClosing: true,
          });
        }
        if (previousOverlayIdToShow !== null) {
          const instanceToShow = nextInstances.get(previousOverlayIdToShow);
          if (instanceToShow) {
            nextInstances.set(previousOverlayIdToShow, {
              ...(instanceToShow as AnyOverlayInstance<TRegistry>),
              visible: true,
            });
          }
        }
        this.state = {
          instances: nextInstances,
          overlayStack: this.state.overlayStack,
        };

        // Listeners run synchronously and may reopen this ID. Once a newer
        // generation exists, this close must not start timers or remove it.
        this.notifyListeners({ type: 'HIDE', id: runtimeId });
        // The restored overlay is reported even if a HIDE listener removed or
        // reopened this ID, unless the listener changed that overlay itself.
        if (
          previousOverlayIdToShow !== null &&
          this.lifecycles.get(previousOverlayIdToShow) === shownLifecycle &&
          !shownLifecycle?.closed &&
          shownLifecycle?.visibilityChanges === shownAtChange
        ) {
          this.notifyListeners({ type: 'SHOW', id: previousOverlayIdToShow });
        }
        if (!isCurrent()) return;

        const localDuration = options?.exitDuration;
        const globalDuration = this.defaultExitDuration;

        let finalDuration: number | null | undefined;
        if (localDuration === null) {
          finalDuration = null; // Manual removal via onExitComplete
        } else if (localDuration !== undefined) {
          finalDuration = localDuration;
        } else {
          finalDuration = globalDuration;
        }

        if (typeof finalDuration === 'number') {
          if (finalDuration <= 0) {
            // Immediate removal
            this.remove(runtimeId);
          } else {
            lifecycle.exitTimeout = setTimeout(() => {
              lifecycle.exitTimeout = undefined;
              if (isCurrent()) {
                this.remove(runtimeId);
              }
            }, finalDuration);
          }
        }
      },
      onExitComplete: () => {
        // A hidden overlay also plays its exit animation, so an animation
        // library can call this for an overlay that is covered, not closed.
        if (!isCurrent() || !lifecycle.closed) return;
        // remove() also clears a pending exit timeout
        this.remove(runtimeId);
      },
    };

    const instance =
      key !== undefined ? Object.assign(instanceBase, { key }) : instanceBase;

    const nextInstances = new Map(this.state.instances);
    nextInstances.set(runtimeId, instance as AnyOverlayInstance<TRegistry>);
    if (previousOverlayId !== null) {
      const prev = nextInstances.get(previousOverlayId);
      if (prev) {
        nextInstances.set(previousOverlayId, {
          ...(prev as AnyOverlayInstance<TRegistry>),
          visible: false,
        });
      }
    }
    const nextStack = [...this.state.overlayStack, runtimeId];
    this.state = { instances: nextInstances, overlayStack: nextStack };

    const hiddenLifecycle =
      previousOverlayId !== null
        ? this.lifecycles.get(previousOverlayId)
        : undefined;
    if (hiddenLifecycle) hiddenLifecycle.visibilityChanges += 1;
    const hiddenAtChange = hiddenLifecycle?.visibilityChanges;

    this.notifyListeners({ type: 'OPEN', id: runtimeId, key, component });
    // The OPEN listener may have shown, closed or replaced that overlay.
    if (
      previousOverlayId !== null &&
      this.lifecycles.get(previousOverlayId) === hiddenLifecycle &&
      !hiddenLifecycle?.closed &&
      hiddenLifecycle?.visibilityChanges === hiddenAtChange
    ) {
      this.notifyListeners({ type: 'HIDE', id: previousOverlayId });
    }

    return promiseWithId;
  }

  /**
   * The overlay a new 'hide-previous' overlay hides: the nearest one that is
   * not closing and was not opened with `stayVisibleWhenCovered`.
   */
  private findCoverTarget(): OverlayId | null {
    const stack = this.state.overlayStack;
    for (let i = stack.length - 1; i >= 0; i--) {
      const id = stack[i];
      const instance = this.state.instances.get(id);
      if (!instance || instance.isClosing || instance.stayVisibleWhenCovered) {
        continue;
      }
      return id;
    }
    return null;
  }

  /** Whether a released overlay should become visible again. */
  private shouldReveal(id: OverlayId): boolean {
    const instance = this.state.instances.get(id);
    const lifecycle = this.lifecycles.get(id);
    if (!instance || !lifecycle || instance.visible) return false;
    if (lifecycle.closed || lifecycle.hiddenExplicitly) return false;
    for (const other of this.lifecycles.values()) {
      if (!other.closed && other.covers === id) return false;
    }
    return true;
  }

  private remove(id: OverlayId) {
    if (!this.state.instances.has(id)) {
      return;
    }

    // Clear any pending exit timeout and end this generation
    const lifecycle = this.lifecycles.get(id);
    if (lifecycle?.exitTimeout) {
      clearTimeout(lifecycle.exitTimeout);
      lifecycle.exitTimeout = undefined;
    }
    this.lifecycles.delete(id);

    const nextInstances = new Map(this.state.instances);
    nextInstances.delete(id);
    const nextStack = this.state.overlayStack.filter((i) => i !== id);
    this.state = { instances: nextInstances, overlayStack: nextStack };

    this.notifyListeners({ type: 'REMOVE', id });
  }

  private createOverlayId(next: number): OverlayId {
    return `overlay_${next}` as OverlayId;
  }

  private generateId(): OverlayId {
    // Skip values already taken by explicit IDs
    let id: OverlayId;
    do {
      id = this.createOverlayId(this.nextId);
      this.nextId += 1;
    } while (this.state.instances.has(id));
    return id;
  }

  private coerceOrCreateId(id?: OverlayId): OverlayId {
    return id ?? this.generateId();
  }

  private stripInternalOptions<P>(props: OpenOptions<P> | undefined): P {
    if (!props) return {} as P;
    const rest = { ...(props as Record<string, unknown>) };
    delete (rest as { id?: OverlayId }).id;
    delete (rest as { exitDuration?: number | null }).exitDuration;
    delete (rest as { portalTarget?: Element | null }).portalTarget;
    delete (rest as { stackingBehavior?: StackingBehavior }).stackingBehavior;
    delete (rest as { stayVisibleWhenCovered?: boolean })
      .stayVisibleWhenCovered;
    delete (rest as { containerPointerEvents?: string }).containerPointerEvents;
    return rest as P;
  }

  private notifySubscribers() {
    for (const sub of this.subscriptions) {
      try {
        const newValue = sub.selector(this.state);
        if (!Object.is(newValue, sub.lastValue)) {
          sub.lastValue = newValue;
          sub.callback();
        }
      } catch (error) {
        console.error(
          '[react-overlay-manager] A selector threw an error:',
          error
        );
      }
    }
  }

  private notifyListeners(event: ManagerEvent<TRegistry>) {
    this.listeners.forEach((listener) => listener(event));
    this.notifySubscribers();
  }
}
