import React from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {AnimatedPressable} from '../src/components/AnimatedPressable';
import {
  acquireTransitionLock,
  isAnyTransitionRunning,
} from '../src/components/TransitionCoordinator';
import {AnimatedPopupModal} from '../src/components/TransitionModal';
import {
  ScreenTransitionStage,
  useScreenTransition,
} from '../src/components/TransitionStage';
import {
  POPUP_MOTION,
  TRANSITION_MOTION,
  TRIGGER_BUTTON_MOTION,
} from '../src/theme/theme';

describe('Aerion Trigger, Screen, and Popup Transition System', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('exposes exact trigger, screen, and popup motion timings', () => {
    expect(TRIGGER_BUTTON_MOTION.pressScale).toBe(0.98);
    expect(TRIGGER_BUTTON_MOTION.pressInDurationMs).toBe(90);
    expect(TRIGGER_BUTTON_MOTION.pressOutDurationMs).toBe(120);

    expect(TRANSITION_MOTION.screenOutDurationMs).toBe(220);
    expect(TRANSITION_MOTION.screenOutTranslateY).toBe(-8);
    expect(TRANSITION_MOTION.screenInDurationMs).toBe(380);
    expect(TRANSITION_MOTION.screenInTranslateY).toBe(10);

    expect(POPUP_MOTION.backdropInDurationMs).toBe(240);
    expect(POPUP_MOTION.openDurationMs).toBe(380);
    expect(POPUP_MOTION.openTranslateY).toBe(10);
    expect(POPUP_MOTION.openScale).toBe(0.96);
    expect(POPUP_MOTION.closeDurationMs).toBe(220);
    expect(POPUP_MOTION.closeTranslateY).toBe(-8);
    expect(POPUP_MOTION.closeScale).toBe(0.97);
  });

  test('AnimatedPressable only scales (90ms/120ms) and locks during transition for screen/popup triggers', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const triggerPress = jest.fn();
    const regularPress = jest.fn();

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <View>
          <AnimatedPressable
            transitionRole="none"
            onPress={regularPress}
            testID="regular-btn">
            <Text>Regular</Text>
          </AnimatedPressable>
          <AnimatedPressable
            transitionRole="popup"
            onPress={triggerPress}
            testID="popup-trigger-btn">
            <Text>Open Modal</Text>
          </AnimatedPressable>
        </View>,
      );
    });

    const regularInner = tree.root
      .findByProps({testID: 'regular-btn'})
      .findByType(Pressable);
    const popupInner = tree.root
      .findByProps({testID: 'popup-trigger-btn'})
      .findByType(Pressable);

    // Unrelated button must NOT trigger scale animations
    timingSpy.mockClear();
    await ReactTestRenderer.act(async () => {
      regularInner.props.onPressIn({});
      regularInner.props.onPressOut({});
      regularInner.props.onPress({});
    });
    expect(timingSpy).not.toHaveBeenCalled();
    expect(regularPress).toHaveBeenCalledTimes(1);

    // Popup trigger uses 1 -> 0.98 (90ms) pressIn and 1 (120ms) pressOut
    await ReactTestRenderer.act(async () => {
      popupInner.props.onPressIn({});
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 0.98,
        duration: 90,
        useNativeDriver: true,
      }),
    );

    timingSpy.mockClear();
    await ReactTestRenderer.act(async () => {
      popupInner.props.onPressOut({});
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 1,
        duration: 120,
        useNativeDriver: true,
      }),
    );

    // Active transition locks trigger/close rapid taps without locking non-trigger controls
    const releaseLock = acquireTransitionLock(500);
    expect(isAnyTransitionRunning()).toBe(true);

    await ReactTestRenderer.act(async () => {
      popupInner.props.onPress({});
      regularInner.props.onPress({});
    });
    expect(triggerPress).toHaveBeenCalledTimes(0);
    expect(regularPress).toHaveBeenCalledTimes(2);

    releaseLock();
    expect(isAnyTransitionRunning()).toBe(false);
    await ReactTestRenderer.act(async () => {
      popupInner.props.onPress({});
    });
    expect(triggerPress).toHaveBeenCalledTimes(1);
  });

  test('AnimatedPopupModal defers Modal unmount until 220ms exit completes and disables popup touches on close', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AnimatedPopupModal visible={false} onRequestClose={jest.fn()}>
          <Text testID="popup-inner">Dialog Content</Text>
        </AnimatedPopupModal>,
      );
    });
    expect(tree.root.findAllByProps({testID: 'popup-inner'})).toHaveLength(0);

    // Open modal
    await ReactTestRenderer.act(async () => {
      tree.update(
        <AnimatedPopupModal visible={true} onRequestClose={jest.fn()}>
          <Text testID="popup-inner">Dialog Content</Text>
        </AnimatedPopupModal>,
      );
    });
    expect(
      tree.root.findAllByProps({testID: 'popup-inner'}).length,
    ).toBeGreaterThan(0);

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(400);
    });

    // Begin closing: stays mounted with pointerEvents="none" while exit animation runs
    // (React Native's Jest NativeAnimated mock completes startAnimatingNode in 16ms)
    await ReactTestRenderer.act(async () => {
      tree.update(
        <AnimatedPopupModal visible={false} onRequestClose={jest.fn()}>
          <Text testID="popup-inner">Dialog Content</Text>
        </AnimatedPopupModal>,
      );
    });
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(5);
    });
    expect(
      tree.root.findAllByProps({testID: 'popup-inner'}).length,
    ).toBeGreaterThan(0);
    const lockedContainers = tree.root.findAllByProps({pointerEvents: 'none'});
    expect(lockedContainers.length).toBeGreaterThan(0);

    // After exit animation finishes, modal unmounts cleanly
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(240);
    });
    expect(tree.root.findAllByProps({testID: 'popup-inner'})).toHaveLength(0);
  });

  test('AnimatedPopupModal switches instantaneously (0ms) when Reduce Motion is enabled', async () => {
    const spy = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

    try {
      let tree!: ReactTestRenderer.ReactTestRenderer;
      await ReactTestRenderer.act(async () => {
        tree = ReactTestRenderer.create(
          <AnimatedPopupModal visible={true} onRequestClose={jest.fn()}>
            <Text testID="popup-reduced-inner">Reduced Motion Dialog</Text>
          </AnimatedPopupModal>,
        );
      });
      expect(
        tree.root.findAllByProps({testID: 'popup-reduced-inner'}).length,
      ).toBeGreaterThan(0);

      await ReactTestRenderer.act(async () => {
        tree.update(
          <AnimatedPopupModal visible={false} onRequestClose={jest.fn()}>
            <Text testID="popup-reduced-inner">Reduced Motion Dialog</Text>
          </AnimatedPopupModal>,
        );
      });
      expect(
        tree.root.findAllByProps({testID: 'popup-reduced-inner'}),
      ).toHaveLength(0);
    } finally {
      spy.mockImplementation(() => Promise.resolve(false));
      spy.mockRestore();
    }
  });

  test('useScreenTransition resets scroll, sets pointerEvents="none" during 220ms exit, and completes navigation', async () => {
    const scrollToMock = jest.fn();
    const afterExitMock = jest.fn();

    function TestScreen() {
      const scrollRef = React.useRef<ScrollView | null>({
        scrollTo: scrollToMock,
      } as unknown as ScrollView);
      const {stageStyle, isTransitioning, triggerExitThen} =
        useScreenTransition({scrollRef});

      return (
        <ScreenTransitionStage
          stageStyle={stageStyle}
          isTransitioning={isTransitioning}
          testID="test-stage">
          <AnimatedPressable
            transitionRole="screen"
            onPress={() => triggerExitThen(afterExitMock)}
            testID="nav-next-btn">
            <Text>Go Next</Text>
          </AnimatedPressable>
        </ScreenTransitionStage>
      );
    }

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(<TestScreen />);
    });

    // Scroll reset occurs on incoming page mount
    expect(scrollToMock).toHaveBeenCalledWith({y: 0, animated: false});

    const stageHost = tree.root
      .findByProps({testID: 'test-stage'})
      .findByType(Animated.View);
    expect(stageHost.props.pointerEvents).toBe('auto');

    // Trigger exit: immediately disables touches & waits 220ms before navigating
    const navBtn = tree.root
      .findByProps({testID: 'nav-next-btn'})
      .findByType(Pressable);
    await ReactTestRenderer.act(async () => {
      navBtn.props.onPress({});
    });
    expect(
      tree.root.findByProps({testID: 'test-stage'}).findByType(Animated.View)
        .props.pointerEvents,
    ).toBe('none');
    expect(isAnyTransitionRunning()).toBe(true);
    expect(afterExitMock).not.toHaveBeenCalled();

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(240);
    });
    expect(afterExitMock).toHaveBeenCalledTimes(1);

    // Finish entry lock window (380ms)
    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(isAnyTransitionRunning()).toBe(false);
  });
});
