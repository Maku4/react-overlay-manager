import { expectAssignable, expectError, expectType } from 'tsd';
import {
  createOverlayManager,
  defineOverlay,
  STAY_VISIBLE_OVERLAYS_ATTRIBUTE,
  StayVisibleOverlays,
  type OverlayComponent,
  type OverlayDefaultOptions,
  type OverlayResult,
  type StayVisibleOverlaysProps,
} from '../src';

type PreviewProps = { content: string };

// defineOverlay keeps props and result types with defaults
const Preview = defineOverlay<PreviewProps, boolean>(
  ({ content, close }) => {
    expectType<string>(content);
    expectError(close('no'));
    return null as any;
  },
  { stayVisibleWhenCovered: true }
);
expectType<OverlayComponent<PreviewProps, boolean>>(Preview);
expectType<boolean | undefined>(
  null as unknown as OverlayResult<typeof Preview>
);

// Every manager option except id
defineOverlay<PreviewProps, void>(() => null as any, {
  exitDuration: null,
  portalTarget: null,
  stackingBehavior: 'stack',
  stayVisibleWhenCovered: false,
  containerPointerEvents: 'auto',
});
defineOverlay<PreviewProps, void>(() => null as any, {});
expectError(defineOverlay<PreviewProps, void>(() => null as any, { id: 'x' }));
expectError(
  defineOverlay<PreviewProps, void>(() => null as any, {
    stackingBehavior: 'later',
  })
);
expectError(
  defineOverlay<PreviewProps, void>(() => null as any, { content: 'x' })
);
expectAssignable<OverlayDefaultOptions>({ portalTarget: document.body });

// open() still requires the component's props
const manager = createOverlayManager({ preview: Preview });
expectType<boolean | undefined>(
  await manager.open('preview', { content: 'x' })
);
expectError(manager.open('preview'));
manager.open(Preview, { content: 'x', stayVisibleWhenCovered: false });

// StayVisibleOverlays props
expectType<'data-stay-visible-overlays'>(STAY_VISIBLE_OVERLAYS_ATTRIBUTE);
expectAssignable<StayVisibleOverlaysProps>({});
expectAssignable<StayVisibleOverlaysProps>({
  active: false,
  manager,
  className: 'slot',
  style: { outline: 'none' },
  id: 'slot',
  'data-testid': 'slot',
});
expectError<StayVisibleOverlaysProps>({ children: 'x' });
expectError<StayVisibleOverlaysProps>({ manager: {} });
expectType<typeof StayVisibleOverlays>(StayVisibleOverlays);
