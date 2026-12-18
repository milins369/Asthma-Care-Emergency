import {useEffect, useState} from 'react';
import {AccessibilityInfo} from 'react-native';
import {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  ZoomIn,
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

export const SPLASH_EASE_OUT = Easing.bezier(0.22, 1, 0.36, 1);
export const SPLASH_EASE_IN = Easing.in(Easing.cubic);
export const PRESS_EASE_OUT = Easing.out(Easing.ease);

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
  pressScale: 0.97,
  pressDurationMs: 100,
  hoverLiftY: -1,
  hoverDurationMs: 150,
  screenOutDurationMs: 220,
  screenOutTranslateY: -8,
  screenInDurationMs: 380,
  screenInTranslateY: 10,
  stepPillDurationMs: 300,
} as const;

export const TRIGGER_BUTTON_MOTION = {
  pressScale: 0.98,
  pressInDurationMs: 90,
  pressOutDurationMs: 120,
} as const;

export const POPUP_MOTION = {
  backdropInDurationMs: 240,
  openDurationMs: 380,
  openTranslateY: 10,
  openScale: 0.96,
  closeDurationMs: 220,
  closeTranslateY: -8,
  closeScale: 0.97,
} as const;

export const MOTION = {
  snappySpring: {
    damping: 15,
    stiffness: 290,
    mass: 0.78,
  } satisfies WithSpringConfig,

  fluidSheetSpring: {
    damping: 22,
    stiffness: 230,
    mass: 0.9,
  } satisfies WithSpringConfig,

  gentleReveal: {
    damping: 16,
    stiffness: 165,
    mass: 0.92,
  } satisfies WithSpringConfig,

  elasticDockSpring: {
    damping: 13,
    stiffness: 210,
    mass: 0.85,
  } satisfies WithSpringConfig,

  staggerStepMs: 55,
  pressScale: TRANSITION_MOTION.pressScale,
} as const;

export function staggeredEntry(index: number) {
  return FadeInDown.delay(index * MOTION.staggerStepMs)
    .springify()
    .damping(MOTION.gentleReveal.damping)
    .stiffness(MOTION.gentleReveal.stiffness);
}

export function zoomPopEntry(index: number = 0) {
  return ZoomIn.delay(index * MOTION.staggerStepMs)
    .springify()
    .damping(14)
    .stiffness(210);
}

export const fluidLayout = LinearTransition.springify()
  .damping(MOTION.fluidSheetSpring.damping)
  .stiffness(MOTION.fluidSheetSpring.stiffness);

export const smoothFadeIn = FadeIn.duration(260);
export const smoothFadeOut = FadeOut.duration(180);
