import { expectAssignable, expectError, expectType } from 'tsd';
import {
  createMovablePortalTarget,
  createOverlayManager,
  type MovablePortalTarget,
  type MovablePortalTargetRelease,
} from '../src';

const target = createMovablePortalTarget();
expectType<MovablePortalTarget>(target);
expectType<MovablePortalTarget>(createMovablePortalTarget(document.body));
expectType<HTMLElement | null>(target.element);
expectType<MovablePortalTargetRelease>(target.mountIn(document.body));
expectType<void>(target.mountIn(document.body)());

expectError((target.element = null));

const manager = createOverlayManager();
expectAssignable<Parameters<typeof manager.open>[1]>({
  portalTarget: target.element,
});
