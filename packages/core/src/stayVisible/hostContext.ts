import { createContext } from 'react';
import type { OverlayManagerCore } from '../manager/OverlayManagerCore';

/**
 * What `OverlayItem` tells the content of a managed overlay. Read-only.
 * @internal
 */
export interface OverlayHostState {
  readonly manager: OverlayManagerCore<any>;
  readonly visible: boolean;
  readonly isClosing: boolean;
}

/** @internal */
export const OverlayHostContext = createContext<OverlayHostState | null>(null);
