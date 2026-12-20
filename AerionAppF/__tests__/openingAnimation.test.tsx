import React from 'react';
import {Animated} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {AerionAnimatedLogoMark} from '../src/components/AerionAnimatedLogoMark';
import {AerionOpeningOverlay} from '../src/components/AerionOpeningOverlay';
import {
  DashboardSkeletonOverlay,
  RoleSkeletonOverlay,
} from '../src/components/OpeningSkeletonOverlay';
import {
  OpeningTransitionProvider,
  useOpeningTransition,
} from '../src/components/OpeningTransitionContext';

function MorphHarness() {
  const ctx = useOpeningTransition();
  return (
    <>
      <AerionOpeningOverlay />
      <React.Fragment>
        <HarnessActions ctx={ctx} />
      </React.Fragment>
    </>
  );
}

let capturedCtx: ReturnType<typeof useOpeningTransition> | null = null;
function HarnessActions({
  ctx,
}: {
  ctx: ReturnType<typeof useOpeningTransition>;
}) {
  capturedCtx = ctx;
  return null;
}

describe('Aerion Opening Animation (Case 1 Homepage Morph & Case 2 Login Center Morph)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    capturedCtx = null;
  });

  afterEach(() => {
    ReactTestRenderer.act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('AerionAnimatedLogoMark renders animated phase layers and static mark cleanly', async () => {
    const leg = new Animated.Value(0.5);
    const inhaler = new Animated.Value(0.5);
    const pump = new Animated.Value(0.5);
    const puff = new Animated.Value(0.5);
    const cloud = new Animated.Value(0.5);

    let animatedTree!: ReactTestRenderer.ReactTestRenderer;
    let staticTree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      animatedTree = ReactTestRenderer.create(
        <AerionAnimatedLogoMark
          size={196}
          legProgress={leg}
          inhalerProgress={inhaler}
          pumpProgress={pump}
          puffProgress={puff}
          cloudProgress={cloud}
          testID="anim-logo"
        />,
      );
      staticTree = ReactTestRenderer.create(
        <AerionAnimatedLogoMark size={112} staticComplete testID="static-logo" />,
      );
    });

    expect(animatedTree.root.findByProps({testID: 'anim-logo'})).toBeTruthy();
    expect(staticTree.root.findByProps({testID: 'static-logo'})).toBeTruthy();
  });

  test('Case 1 (Homepage): renders top header logo morph + bottom SOS circle, then settles cleanly', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <OpeningTransitionProvider>
          <MorphHarness />
        </OpeningTransitionProvider>,
      );
    });

    expect(
      tree.root.findAllByProps({testID: 'aerion-opening-morph-overlay'}),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      capturedCtx?.registerHeaderLogoTarget({cx: 42, cy: 62, size: 36});
      capturedCtx?.registerSosTarget({cx: 180, cy: 710, size: 70});
      capturedCtx?.beginMorph({mode: 'home', includeSos: true});
    });

    expect(
      tree.root.findByProps({testID: 'opening-morph-logo-circle'}),
    ).toBeTruthy();
    expect(
      tree.root.findByProps({testID: 'opening-morph-sos-circle'}),
    ).toBeTruthy();

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(1000);
    });

    expect(capturedCtx?.mode).toBe('done');
    expect(
      tree.root.findAllByProps({testID: 'aerion-opening-morph-overlay'}),
    ).toHaveLength(0);
  });

  test('Case 2 (Login/Role): renders only center logo iris morph (no SOS circle) and turns off when settled', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <OpeningTransitionProvider>
          <MorphHarness />
        </OpeningTransitionProvider>,
      );
    });

    await ReactTestRenderer.act(async () => {
      capturedCtx?.registerRoleLogoTarget({cx: 180, cy: 260, size: 108});
      capturedCtx?.beginMorph({mode: 'role', includeSos: false});
    });

    expect(
      tree.root.findByProps({testID: 'opening-morph-logo-circle'}),
    ).toBeTruthy();
    expect(
      tree.root.findAllByProps({testID: 'opening-morph-sos-circle'}),
    ).toHaveLength(0);

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(900);
    });

    expect(capturedCtx?.mode).toBe('done');
    expect(
      tree.root.findAllByProps({testID: 'aerion-opening-morph-overlay'}),
    ).toHaveLength(0);
  });

  test('Skeleton overlays render while closing morph runs and hide cleanly when ready', async () => {
    let dashTree!: ReactTestRenderer.ReactTestRenderer;
    let roleTree!: ReactTestRenderer.ReactTestRenderer;

    await ReactTestRenderer.act(async () => {
      dashTree = ReactTestRenderer.create(
        <DashboardSkeletonOverlay visible topPadding={80} variant="patient" />,
      );
      roleTree = ReactTestRenderer.create(<RoleSkeletonOverlay visible />);
    });

    expect(
      dashTree.root.findByProps({testID: 'dashboard-opening-skeleton'}),
    ).toBeTruthy();
    expect(
      roleTree.root.findByProps({testID: 'role-opening-skeleton'}),
    ).toBeTruthy();

    await ReactTestRenderer.act(async () => {
      dashTree.update(
        <DashboardSkeletonOverlay
          visible={false}
          topPadding={80}
          variant="patient"
        />,
      );
      roleTree.update(<RoleSkeletonOverlay visible={false} />);
    });

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(350);
    });

    expect(
      dashTree.root.findAllByProps({testID: 'dashboard-opening-skeleton'}),
    ).toHaveLength(0);
    expect(
      roleTree.root.findAllByProps({testID: 'role-opening-skeleton'}),
    ).toHaveLength(0);
  });
});
