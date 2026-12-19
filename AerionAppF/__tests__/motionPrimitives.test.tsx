import React from 'react';
import {AccessibilityInfo, Animated as RNAnimated, Text} from 'react-native';
import ReactTestRenderer, {act} from 'react-test-renderer';
import {AnimatedPressable} from '../src/components/AnimatedPressable';
import {
  HeroFloatDepth,
  PopBadge,
  ScrollRevealView,
  ShimmerBar,
  SpinningIcon,
  ValidationShakeView,
} from '../src/components/MotionPrimitives';
import {ScreenTransitionEntry} from '../src/components/ReusableSplashScreen';
import {AnimatedPopupModal} from '../src/components/TransitionModal';
import {
  clearTapOrigin,
  recordTapOrigin,
} from '../src/components/TransitionOrigin';
import {WheelTimePicker} from '../src/components/WheelTimePicker';
import {AppProvider} from '../src/context/AppContext';
import {MedicationsScreen} from '../src/screens/MedicationsScreen';
import {
  ENERGETIC_CURVE,
  FONT_FAMILIES,
  MOTION,
  POPUP_MOTION,
  TRANSITION_MOTION,
  bannerEnter,
  bannerExit,
  tooltipEnter,
  tooltipExit,
} from '../src/theme/theme';

describe('Aerion Motion Primitives & Unified Interaction System', () => {
  afterEach(() => {
    clearTapOrigin();
    jest.restoreAllMocks();
  });

  test('exports energetic motion tokens, popup timings, and bouncy springs', () => {
    expect(ENERGETIC_CURVE).toBeDefined();
    expect(MOTION.bouncyChipSpring.stiffness).toBe(360);
    expect(MOTION.bouncyChipSpring.damping).toBe(13);

    expect(TRANSITION_MOTION.hoverScale).toBe(1.015);
    expect(TRANSITION_MOTION.hoverDurationMs).toBe(150);
    expect(TRANSITION_MOTION.drawerOpenDurationMs).toBe(280);
    expect(TRANSITION_MOTION.drawerCloseDurationMs).toBe(210);
    expect(TRANSITION_MOTION.validationShakeDurationMs).toBe(280);

    expect(POPUP_MOTION.backdropInDurationMs).toBe(220);
    expect(POPUP_MOTION.openDurationMs).toBe(290);
    expect(POPUP_MOTION.openScale).toBe(0.93);
    expect(POPUP_MOTION.closeDurationMs).toBe(180);

    expect(bannerEnter).toBeDefined();
    expect(bannerExit).toBeDefined();
    expect(tooltipEnter).toBeDefined();
    expect(tooltipExit).toBeDefined();
  });

  test('ValidationShakeView, HeroFloatDepth, SpinningIcon, ShimmerBar, PopBadge, and ScrollRevealView render and transition cleanly', async () => {
    jest.useFakeTimers();

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <>
          <ValidationShakeView triggerKey={null}>
            <Text testID="shake-child">Input</Text>
          </ValidationShakeView>
          <HeroFloatDepth amplitude={4} durationMs={2600}>
            <Text testID="float-child">Hero</Text>
          </HeroFloatDepth>
          <SpinningIcon spinning={false}>
            <Text testID="spin-child">Refresh</Text>
          </SpinningIcon>
          <ShimmerBar width={120} height={14} delayMs={60} />
          <PopBadge activeKey={false}>
            <Text testID="badge-child">Saved</Text>
          </PopBadge>
          <ScrollRevealView scrollBottom={800}>
            <Text testID="reveal-child">Section</Text>
          </ScrollRevealView>
        </>,
      );
      await Promise.resolve();
    });

    expect(tree!.root.findByProps({testID: 'shake-child'}).props.children).toBe(
      'Input',
    );
    expect(tree!.root.findByProps({testID: 'float-child'}).props.children).toBe(
      'Hero',
    );
    expect(tree!.root.findByProps({testID: 'spin-child'}).props.children).toBe(
      'Refresh',
    );
    expect(tree!.root.findByProps({testID: 'badge-child'}).props.children).toBe(
      'Saved',
    );
    expect(
      tree!.root.findByProps({testID: 'reveal-child'}).props.children,
    ).toBe('Section');

    // Trigger validation shake, spinning icon active state, and badge toggle
    await act(async () => {
      tree!.update(
        <>
          <ValidationShakeView triggerKey="Required field">
            <Text testID="shake-child">Input</Text>
          </ValidationShakeView>
          <HeroFloatDepth amplitude={4} durationMs={2600}>
            <Text testID="float-child">Hero</Text>
          </HeroFloatDepth>
          <SpinningIcon spinning={true}>
            <Text testID="spin-child">Refresh</Text>
          </SpinningIcon>
          <ShimmerBar width={120} height={14} delayMs={60} />
          <PopBadge activeKey={true}>
            <Text testID="badge-child">Saved</Text>
          </PopBadge>
          <ScrollRevealView scrollBottom={800}>
            <Text testID="reveal-child">Section</Text>
          </ScrollRevealView>
        </>,
      );
      jest.advanceTimersByTime(500);
    });

    await act(async () => {
      tree!.unmount();
    });
    jest.useRealTimers();
  });

  test('AnimatedPressable animates hover and focus feedback and skips scaling when Reduce Motion is enabled', async () => {
    const timingSpy = jest.spyOn(RNAnimated, 'timing');

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <AnimatedPressable testID="hover-focus-btn">
          <Text>Action</Text>
        </AnimatedPressable>,
      );
      await Promise.resolve();
    });

    const pressable = tree!.root
      .findAllByProps({testID: 'hover-focus-btn'})
      .find(node => typeof node.props.onHoverOut === 'function')!;

    await act(async () => {
      pressable.props.onHoverIn({});
      pressable.props.onFocus({});
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: TRANSITION_MOTION.hoverScale,
        duration: TRANSITION_MOTION.hoverDurationMs,
        useNativeDriver: true,
      }),
    );

    await act(async () => {
      pressable.props.onHoverOut({});
      pressable.props.onBlur({});
    });
    await act(async () => {
      tree!.unmount();
    });

    // Now test Reduced Motion active -> no timing calls on pressIn / hoverIn
    timingSpy.mockClear();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

    let reducedTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      reducedTree = ReactTestRenderer.create(
        <AnimatedPressable testID="reduced-btn">
          <Text>Reduced</Text>
        </AnimatedPressable>,
      );
      await Promise.resolve();
    });

    const reducedBtn = reducedTree!.root
      .findAllByProps({testID: 'reduced-btn'})
      .find(node => typeof node.props.onPressIn === 'function')!;
    await act(async () => {
      reducedBtn.props.onPressIn({});
      reducedBtn.props.onHoverIn({});
    });
    expect(timingSpy).not.toHaveBeenCalled();

    await act(async () => {
      reducedTree!.unmount();
    });
  });

  test('ScreenTransitionEntry supports smooth depth scaleStart alongside opacity and translateY', async () => {
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(false);
    const timingSpy = jest.spyOn(RNAnimated, 'timing');
    let tree: ReactTestRenderer.ReactTestRenderer;

    await act(async () => {
      tree = ReactTestRenderer.create(
        <ScreenTransitionEntry
          duration={280}
          translateYStart={6}
          scaleStart={0.99}
          testID="smooth-entry">
          <Text>Screen Body</Text>
        </ScreenTransitionEntry>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 1,
        duration: 280,
        useNativeDriver: true,
      }),
    );

    await act(async () => {
      tree!.unmount();
    });
  });

  test('MedicationsScreen shows alarm-only controls, compact no-scroll modal layout, and bold labels', async () => {
    const mockNav = {
      navigate: jest.fn(),
      goBack: jest.fn(),
      replace: jest.fn(),
      reset: jest.fn(),
      canGoBack: jest.fn(() => true),
    } as unknown as never;

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        <AppProvider>
          <MedicationsScreen
            navigation={mockNav}
            route={{key: 'Medications', name: 'Medications'}}
          />
        </AppProvider>,
      );
      await Promise.resolve();
    });

    // Open Add Medication Alarm modal
    const addBtn = tree!.root.findByProps({testID: 'add-medication-btn'});
    await act(async () => {
      addBtn.props.onPress({});
      await Promise.resolve();
    });

    // Notification reminder type option must be removed (Alarm only)
    expect(
      tree!.root.findAllByProps({testID: 'reminder-type-notification'}),
    ).toHaveLength(0);
    expect(
      tree!.root.findAllByProps({testID: 'reminder-type-alarm'}),
    ).toHaveLength(0);

    // Compact WheelTimePicker (42px rowHeight -> 126px total) keeps modal non-scrolling
    const wheel = tree!.root.findByType(WheelTimePicker);
    expect(wheel.props.rowHeight).toBe(42);

    // Save button should reflect Alarm-only flow
    const saveBtn = tree!.root.findByProps({testID: 'save-medication-btn'});
    expect(saveBtn.props.title).toBe('Save & Set Alarm');

    // Bold labels inside modal & page use AmazonEmber-Bold
    const fieldTexts = tree!.root
      .findAllByType(Text)
      .filter(node => node.props.children === 'Alarm Time');
    expect(fieldTexts.length).toBeGreaterThan(0);
    const flatStyle = Object.assign(
      {},
      ...[].concat(fieldTexts[0].props.style),
    );
    expect(flatStyle.fontFamily).toBe(FONT_FAMILIES.title);

    await act(async () => {
      tree!.unmount();
    });
  });

  test('Origin-anchored AnimatedPopupModal and ScreenTransitionEntry expand smoothly from tapped button coordinates', async () => {
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(false);
    const timingSpy = jest.spyOn(RNAnimated, 'timing');

    // Simulate user tapping a lower-right trigger button before opening modal & screen
    recordTapOrigin({x: 240, y: 620, width: 140, height: 48});

    let popupTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      popupTree = ReactTestRenderer.create(
        <AnimatedPopupModal visible={true} onRequestClose={jest.fn()}>
          <Text testID="origin-popup-body">Origin Modal</Text>
        </AnimatedPopupModal>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 1,
        duration: POPUP_MOTION.openDurationMs,
        useNativeDriver: true,
      }),
    );

    await act(async () => {
      popupTree!.unmount();
    });

    timingSpy.mockClear();
    recordTapOrigin({x: 40, y: 500, width: 220, height: 52});

    let screenTree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      screenTree = ReactTestRenderer.create(
        <ScreenTransitionEntry duration={300} testID="origin-screen-entry">
          <Text>Origin Screen</Text>
        </ScreenTransitionEntry>,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(timingSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    );

    await act(async () => {
      screenTree!.unmount();
    });
    jest.useRealTimers();
  });
});
