import {useEffect, useState} from 'react';
import {AccessibilityInfo} from 'react-native';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInLeft,
  FadeInRight,
  FadeInUp,
  FadeOut,
  FadeOutDown,
  FadeOutUp,
  LinearTransition,
  ReduceMotion,
  ZoomIn,
  ZoomOut,
  type WithSpringConfig,
} from 'react-native-reanimated';

export async function isReducedMotionEnabled(): Promise<boolean> {
  try {
    return Boolean(await AccessibilityInfo.isReduceMotionEnabled());
  } catch {
    return false;
  }
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let mounted = true;
    isReducedMotionEnabled().then(enabled => {
      if (mounted) {
        setReduced(enabled);
      }
    });

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      enabled => {
        if (mounted) {
          setReduced(Boolean(enabled));
        }
      },
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, []);

  return reduced;
}

// Primary motion curves: energetic, crisp deceleration with smooth settle
export const SPLASH_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
export const SPLASH_EASE_IN = Easing.in(Easing.cubic);
export const PRESS_EASE_OUT = Easing.out(Easing.quad);
export const ENERGETIC_CURVE = Easing.bezier(0.16, 1, 0.3, 1);

export const SPLASH_MOTION = {
  introDurationMs: 660,
  introScaleStart: 0.93,
  introScaleEnd: 1,
  holdUntilMs: 2500,
  holdDurationMs: 1840,
  exitDurationMs: 220,
  exitTranslateY: -8,
  mainEntryDurationMs: 380,
  mainEntryTranslateY: 10,
  // Reduced-motion fallbacks
  reducedIntroDurationMs: 0,
  reducedHoldDurationMs: 220,
  reducedExitDurationMs: 0,
  reducedMainEntryDurationMs: 0,
} as const;

export const TRANSITION_MOTION = {
  pressScale: 0.965,
  pressInDurationMs: 90,
  pressOutDurationMs: 160,
  hoverScale: 1.015,
  hoverLiftY: -1,
  hoverDurationMs: 150,
  screenInDurationMs: 320,
  screenInTranslateY: 10,
  tabFadeDurationMs: 240,
  stepTransitionDurationMs: 260,
  stepPillDurationMs: 300,
  drawerOpenDurationMs: 280,
  drawerCloseDurationMs: 210,
  validationShakeDurationMs: 280,
} as const;

export const POPUP_MOTION = {
  backdropInDurationMs: 220,
  openDurationMs: 290,
  openTranslateY: 16,
  openScale: 0.93,
  closeDurationMs: 180,
  closeTranslateY: 10,
  closeScale: 0.96,
} as const;

export const MOTION = {
  snappySpring: {
    damping: 16,
    stiffness: 320,
    mass: 0.78,
  } satisfies WithSpringConfig,

  bouncyChipSpring: {
    damping: 13,
    stiffness: 360,
    mass: 0.72,
  } satisfies WithSpringConfig,

  fluidSheetSpring: {
    damping: 22,
    stiffness: 240,
    mass: 0.88,
  } satisfies WithSpringConfig,

  gentleReveal: {
    damping: 18,
    stiffness: 185,
    mass: 0.9,
  } satisfies WithSpringConfig,

  elasticDockSpring: {
    damping: 14,
    stiffness: 215,
    mass: 0.85,
  } satisfies WithSpringConfig,

  staggerStepMs: 50,
  pressScale: TRANSITION_MOTION.pressScale,
} as const;

export function staggeredEntry(index: number, delayBaseMs: number = 0) {
  return FadeInDown.delay(delayBaseMs + index * MOTION.staggerStepMs)
    .duration(310)
    .easing(ENERGETIC_CURVE)
    .reduceMotion(ReduceMotion.System);
}

export function heroReveal(index: number = 0) {
  return FadeInUp.delay(index * MOTION.staggerStepMs)
    .duration(340)
    .easing(ENERGETIC_CURVE)
    .reduceMotion(ReduceMotion.System);
}

export function zoomPopEntry(index: number = 0) {
  return ZoomIn.delay(index * MOTION.staggerStepMs)
    .duration(300)
    .easing(ENERGETIC_CURVE)
    .reduceMotion(ReduceMotion.System);
}

export const zoomPopExit = ZoomOut.duration(160).reduceMotion(
  ReduceMotion.System,
);

export function stepSlideEntry(direction: 1 | -1) {
  const builder = direction >= 0 ? FadeInRight : FadeInLeft;
  return builder
    .duration(TRANSITION_MOTION.stepTransitionDurationMs)
    .easing(ENERGETIC_CURVE)
    .reduceMotion(ReduceMotion.System);
}

export const fluidLayout = LinearTransition.springify()
  .damping(MOTION.fluidSheetSpring.damping)
  .stiffness(MOTION.fluidSheetSpring.stiffness)
  .reduceMotion(ReduceMotion.System);

export const smoothFadeIn = FadeIn.duration(220)
  .easing(SPLASH_EASE_OUT)
  .reduceMotion(ReduceMotion.System);

export const smoothFadeOut = FadeOut.duration(160).reduceMotion(
  ReduceMotion.System,
);

export const bannerEnter = FadeInDown.duration(260)
  .easing(ENERGETIC_CURVE)
  .reduceMotion(ReduceMotion.System);

export const bannerExit = FadeOutUp.duration(180).reduceMotion(
  ReduceMotion.System,
);

export const tooltipEnter = FadeInUp.duration(220)
  .easing(ENERGETIC_CURVE)
  .reduceMotion(ReduceMotion.System);

export const tooltipExit = FadeOutDown.duration(160).reduceMotion(
  ReduceMotion.System,
);
