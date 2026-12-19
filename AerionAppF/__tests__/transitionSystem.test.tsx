import React from 'react';
import {AccessibilityInfo, Animated, Pressable, Text, View} from 'react-native';
import ReactTestRenderer from 'react-test-renderer';
import {AnimatedPressable} from '../src/components/AnimatedPressable';
import {ScreenTransitionEntry} from '../src/components/ReusableSplashScreen';
import {StepProgressBar} from '../src/components/StepProgressBar';
import {AnimatedPopupModal} from '../src/components/TransitionModal';
import {
  POPUP_MOTION,
  SPLASH_MOTION,
  TRANSITION_MOTION,
  stepSlideEntry,
} from '../src/theme/theme';

describe('Aerion Smooth Transition System', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    ReactTestRenderer.act(() => {
      jest.runOnlyPendingTimers();
    });
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  test('exposes splash, press, modal, tab fade, and step transition timings', () => {
    expect(SPLASH_MOTION.introDurationMs).toBe(660);
    expect(SPLASH_MOTION.holdUntilMs).toBe(2500);
    expect(SPLASH_MOTION.exitDurationMs).toBe(220);
    expect(SPLASH_MOTION.mainEntryDurationMs).toBe(380);

    expect(TRANSITION_MOTION.pressScale).toBe(0.965);
    expect(TRANSITION_MOTION.pressInDurationMs).toBe(90);
    expect(TRANSITION_MOTION.pressOutDurationMs).toBe(160);
    expect(TRANSITION_MOTION.tabFadeDurationMs).toBe(240);
    expect(TRANSITION_MOTION.stepTransitionDurationMs).toBe(260);
    expect(TRANSITION_MOTION.stepPillDurationMs).toBe(300);

    expect(POPUP_MOTION.backdropInDurationMs).toBe(220);
    expect(POPUP_MOTION.openDurationMs).toBe(290);
    expect(POPUP_MOTION.openTranslateY).toBe(16);
    expect(POPUP_MOTION.openScale).toBe(0.93);
    expect(POPUP_MOTION.closeDurationMs).toBe(180);
    expect(POPUP_MOTION.closeTranslateY).toBe(10);
    expect(POPUP_MOTION.closeScale).toBe(0.96);

    expect(stepSlideEntry(1)).toBeTruthy();
    expect(stepSlideEntry(-1)).toBeTruthy();
  });

  test('AnimatedPressable gives smooth tactile press feedback without blocking sibling buttons', async () => {
    const timingSpy = jest.spyOn(Animated, 'timing');
    const primaryPress = jest.fn();
    const siblingPress = jest.fn();
    const staticPress = jest.fn();

    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <View>
          <AnimatedPressable
            preventDoubleTap
            doubleTapLockMs={250}
            onPress={primaryPress}
            testID="tactile-btn">
            <Text>Action</Text>
          </AnimatedPressable>
          <AnimatedPressable onPress={siblingPress} testID="sibling-btn">
            <Text>Sibling</Text>
          </AnimatedPressable>
          <AnimatedPressable
            scaleTo={1}
            onPress={staticPress}
            testID="static-btn">
            <Text>Static</Text>
          </AnimatedPressable>
        </View>,
      );
    });

    const tactileInner = tree.root
      .findByProps({testID: 'tactile-btn'})
      .findByType(Pressable);
    const siblingInner = tree.root
      .findByProps({testID: 'sibling-btn'})
      .findByType(Pressable);
    const staticInner = tree.root
      .findByProps({testID: 'static-btn'})
      .findByType(Pressable);

    timingSpy.mockClear();
    await ReactTestRenderer.act(async () => {
      staticInner.props.onPressIn({});
      staticInner.props.onPressOut({});
      staticInner.props.onPress({});
    });
    expect(timingSpy).not.toHaveBeenCalled();
    expect(staticPress).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      tactileInner.props.onPressIn({});
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 0.965,
        duration: 90,
        useNativeDriver: true,
      }),
    );

    timingSpy.mockClear();
    await ReactTestRenderer.act(async () => {
      tactileInner.props.onPressOut({});
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
    );

    // Local double-tap debounce only debounces that button, never blocks sibling buttons
    await ReactTestRenderer.act(async () => {
      tactileInner.props.onPress({});
      tactileInner.props.onPress({});
      siblingInner.props.onPress({});
    });
    expect(primaryPress).toHaveBeenCalledTimes(1);
    expect(siblingPress).toHaveBeenCalledTimes(1);

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(260);
    });
    await ReactTestRenderer.act(async () => {
      tree.root
        .findByProps({testID: 'tactile-btn'})
        .findByType(Pressable)
        .props.onPress({});
    });
    expect(primaryPress).toHaveBeenCalledTimes(2);
  });

  test('AnimatedPopupModal defers Modal unmount until 180ms close completes and disables touches while closing', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <AnimatedPopupModal visible={false} onRequestClose={jest.fn()}>
          <Text testID="popup-inner">Dialog Content</Text>
        </AnimatedPopupModal>,
      );
    });
    expect(tree.root.findAllByProps({testID: 'popup-inner'})).toHaveLength(0);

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
      jest.advanceTimersByTime(320);
    });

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
    expect(
      tree.root.findAllByProps({pointerEvents: 'none'}).length,
    ).toBeGreaterThan(0);

    await ReactTestRenderer.act(async () => {
      jest.advanceTimersByTime(220);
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

  test('StepProgressBar and ScreenTransitionEntry render active/idle pills and post-splash entry cleanly', async () => {
    let tree!: ReactTestRenderer.ReactTestRenderer;
    await ReactTestRenderer.act(async () => {
      tree = ReactTestRenderer.create(
        <ScreenTransitionEntry testID="post-splash-entry">
          <StepProgressBar totalSteps={4} currentStep={1} />
        </ScreenTransitionEntry>,
      );
    });

    expect(tree.root.findByProps({testID: 'post-splash-entry'})).toBeTruthy();
    expect(tree.root.findByProps({testID: 'step-progress-bar'})).toBeTruthy();
    expect(
      tree.root
        .findAllByProps({testID: 'step-pill-active'})
        .filter(node => node.type === View),
    ).toHaveLength(1);
    expect(
      tree.root
        .findAllByProps({testID: 'step-pill-idle'})
        .filter(node => node.type === View),
    ).toHaveLength(3);
  });
});
