import {NavigationContext} from '@react-navigation/native';
import React, {useCallback, useContext, useEffect, useRef, useState} from 'react';
import {
  Animated as RNAnimated,
  Easing as RNEasing,
  StyleSheet,
  View,
  type ScrollView,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  COLORS,
  SPLASH_EASE_OUT,
  TRANSITION_MOTION,
  useReducedMotion,
} from '../theme/theme';
import {
  acquireTransitionLock,
  getCachedReduceMotion,
  lockNavigationWindow,
  queryReduceMotion,
  useSystemReduceMotion,
} from './TransitionCoordinator';

const SCREEN_ENTRY_CURVE = RNEasing.bezier(0.22, 1, 0.36, 1);
const SCREEN_EXIT_CURVE = RNEasing.in(RNEasing.ease);

export interface UseScreenTransitionOptions {
  /** Optional ScrollView ref reset to y = 0 whenever the page mounts or refocuses. */
  scrollRef?: React.RefObject<ScrollView | null>;
  /** Skip mount entry (e.g. SplashRole where ScreenTransitionEntry runs post-splash). */
  skipInitialEntry?: boolean;
  /** Render at full opacity immediately on mount without running an initial page entry. */
  subStageOnly?: boolean;
}

/**
 * Coordinates current-page upward fade-out (`screen-out`: 1->0, 0px->-8px, 220ms ease-in
 * with immediate `pointerEvents="none"`) followed by incoming-page scroll reset (y = 0)
 * and gentle upward settle (`screen-in`: 0->1, 10px->0px, 380ms cubic-bezier(0.22,1,0.36,1)).
 * Locks duplicate taps globally across transitions, respects Accessibility Reduce Motion
 * (`0ms` instant switch), and cleans up all animations and timers on unmount.
 */
export function useScreenTransition(options?: UseScreenTransitionOptions) {
  const scrollRef = options?.scrollRef;
  const skipInitialEntry = options?.skipInitialEntry ?? false;
  const subStageOnly = options?.subStageOnly ?? false;

  const {reduceMotionRef} = useSystemReduceMotion();
  const [isTransitioning, setIsTransitioning] = useState(false);

  const navigation = useContext(NavigationContext);

  const shouldStartHidden =
    !skipInitialEntry && !subStageOnly && !getCachedReduceMotion();

  const opacity = useRef(
    new RNAnimated.Value(shouldStartHidden ? 0 : 1),
  ).current;
  const translateY = useRef(
    new RNAnimated.Value(
      shouldStartHidden ? TRANSITION_MOTION.screenInTranslateY : 0,
    ),
  ).current;

  const mountedRef = useRef(true);
  const transitioningRef = useRef(false);
  const needsFocusEntryRef = useRef(false);
  const bypassBeforeRemoveRef = useRef(false);
  const animRef = useRef<RNAnimated.CompositeAnimation | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const entryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const releaseLockRef = useRef<(() => void) | null>(null);

  const releaseLocalLock = useCallback(() => {
    releaseLockRef.current?.();
    releaseLockRef.current = null;
  }, []);

  const stopActiveTimersAndAnim = useCallback(() => {
    animRef.current?.stop();
    animRef.current = null;
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (entryTimerRef.current) {
      clearTimeout(entryTimerRef.current);
      entryTimerRef.current = null;
    }
  }, []);

  const runEntryAnimation = useCallback(
    async (withScrollReset: boolean) => {
      stopActiveTimersAndAnim();
      if (withScrollReset) {
        scrollRef?.current?.scrollTo({y: 0, animated: false});
      }

      const reduced = await queryReduceMotion();
      reduceMotionRef.current = reduced;
      if (!mountedRef.current) {
        return;
      }

      if (reduced) {
        opacity.setValue(1);
        translateY.setValue(0);
        transitioningRef.current = false;
        setIsTransitioning(false);
        return;
      }

      opacity.setValue(0);
      translateY.setValue(TRANSITION_MOTION.screenInTranslateY);

      const entryAnim = RNAnimated.parallel([
        RNAnimated.timing(opacity, {
          toValue: 1,
          duration: TRANSITION_MOTION.screenInDurationMs,
          easing: SCREEN_ENTRY_CURVE,
          useNativeDriver: true,
        }),
        RNAnimated.timing(translateY, {
          toValue: 0,
          duration: TRANSITION_MOTION.screenInDurationMs,
          easing: SCREEN_ENTRY_CURVE,
          useNativeDriver: true,
        }),
      ]);
      animRef.current = entryAnim;
      entryAnim.start();
    },
    [opacity, translateY, reduceMotionRef, scrollRef, stopActiveTimersAndAnim],
  );

  // Initial incoming entry on mount
  useEffect(() => {
    mountedRef.current = true;
    if (!skipInitialEntry && !subStageOnly) {
      runEntryAnimation(true);
    }

    return () => {
      mountedRef.current = false;
      stopActiveTimersAndAnim();
      releaseLocalLock();
    };
  }, [
    skipInitialEntry,
    subStageOnly,
    runEntryAnimation,
    stopActiveTimersAndAnim,
    releaseLocalLock,
  ]);

  // Stack focus / blur lifecycle so returning via goBack() or tab switch replays 380ms entry & resets scroll
  useEffect(() => {
    if (subStageOnly || !navigation?.addListener) {
      return;
    }

    const unsubBlur = navigation.addListener('blur', () => {
      needsFocusEntryRef.current = true;
    });

    const unsubFocus = navigation.addListener('focus', () => {
      stopActiveTimersAndAnim();
      releaseLocalLock();
      transitioningRef.current = false;
      bypassBeforeRemoveRef.current = false;
      setIsTransitioning(false);

      if (!needsFocusEntryRef.current) {
        return;
      }
      needsFocusEntryRef.current = false;
      runEntryAnimation(true);
    });

    return () => {
      unsubBlur();
      unsubFocus();
    };
  }, [
    navigation,
    subStageOnly,
    runEntryAnimation,
    stopActiveTimersAndAnim,
    releaseLocalLock,
  ]);

  const triggerExitThen = useCallback(
    (onAfterExit: () => void, opts?: {playEntryAfter?: boolean}) => {
      if (transitioningRef.current) {
        return;
      }
      stopActiveTimersAndAnim();

      transitioningRef.current = true;
      setIsTransitioning(true);

      const finishInstant = () => {
        opacity.setValue(1);
        translateY.setValue(0);
        if (!opts?.playEntryAfter) {
          needsFocusEntryRef.current = true;
          bypassBeforeRemoveRef.current = true;
        }
        onAfterExit();
        transitioningRef.current = false;
        setIsTransitioning(false);
      };

      if (reduceMotionRef.current) {
        finishInstant();
        return;
      }

      releaseLocalLock();
      releaseLockRef.current = acquireTransitionLock(
        TRANSITION_MOTION.screenOutDurationMs +
          TRANSITION_MOTION.screenInDurationMs +
          40,
      );

      let handled = false;
      const handleExitDone = () => {
        if (handled || !mountedRef.current) {
          return;
        }
        handled = true;
        if (exitTimerRef.current) {
          clearTimeout(exitTimerRef.current);
          exitTimerRef.current = null;
        }

        if (opts?.playEntryAfter) {
          needsFocusEntryRef.current = false;
          onAfterExit();
          scrollRef?.current?.scrollTo({y: 0, animated: false});

          if (reduceMotionRef.current) {
            opacity.setValue(1);
            translateY.setValue(0);
            releaseLocalLock();
            transitioningRef.current = false;
            setIsTransitioning(false);
            return;
          }

          opacity.setValue(0);
          translateY.setValue(TRANSITION_MOTION.screenInTranslateY);
          const reEntryAnim = RNAnimated.parallel([
            RNAnimated.timing(opacity, {
              toValue: 1,
              duration: TRANSITION_MOTION.screenInDurationMs,
              easing: SCREEN_ENTRY_CURVE,
              useNativeDriver: true,
            }),
            RNAnimated.timing(translateY, {
              toValue: 0,
              duration: TRANSITION_MOTION.screenInDurationMs,
              easing: SCREEN_ENTRY_CURVE,
              useNativeDriver: true,
            }),
          ]);
          animRef.current = reEntryAnim;
          reEntryAnim.start();

          entryTimerRef.current = setTimeout(() => {
            if (!mountedRef.current) {
              return;
            }
            releaseLocalLock();
            transitioningRef.current = false;
            setIsTransitioning(false);
          }, TRANSITION_MOTION.screenInDurationMs);
        } else {
          needsFocusEntryRef.current = true;
          bypassBeforeRemoveRef.current = true;
          lockNavigationWindow(TRANSITION_MOTION.screenInDurationMs);
          releaseLocalLock();
          transitioningRef.current = false;
          setIsTransitioning(false);
          onAfterExit();
        }
      };

      const exitAnim = RNAnimated.parallel([
        RNAnimated.timing(opacity, {
          toValue: 0,
          duration: TRANSITION_MOTION.screenOutDurationMs,
          easing: SCREEN_EXIT_CURVE,
          useNativeDriver: true,
        }),
        RNAnimated.timing(translateY, {
          toValue: TRANSITION_MOTION.screenOutTranslateY,
          duration: TRANSITION_MOTION.screenOutDurationMs,
          easing: SCREEN_EXIT_CURVE,
          useNativeDriver: true,
        }),
      ]);
      animRef.current = exitAnim;
      exitAnim.start(({finished}) => {
        if (finished) {
          handleExitDone();
        }
      });

      exitTimerRef.current = setTimeout(
        handleExitDone,
        TRANSITION_MOTION.screenOutDurationMs + 20,
      );
    },
    [
      opacity,
      translateY,
      reduceMotionRef,
      scrollRef,
      stopActiveTimersAndAnim,
      releaseLocalLock,
    ],
  );

  const stageStyle = {
    opacity,
    transform: [{translateY}],
  };

  useEffect(() => {
    if (
      subStageOnly ||
      !navigation?.addListener ||
      typeof navigation?.dispatch !== 'function'
    ) {
      return;
    }

    const unsubBeforeRemove = navigation.addListener('beforeRemove', e => {
      if (bypassBeforeRemoveRef.current || reduceMotionRef.current) {
        return;
      }
      const actionType = e.data.action?.type;
      if (actionType !== 'GO_BACK' && actionType !== 'POP') {
        return;
      }
      e.preventDefault();
      if (transitioningRef.current) {
        return;
      }
      triggerExitThen(() => {
        navigation.dispatch(e.data.action);
      });
    });

    return unsubBeforeRemove;
  }, [navigation, subStageOnly, reduceMotionRef, triggerExitThen]);

  return {
    stageStyle,
    isTransitioning,
    triggerExitThen,
  };
}

export interface ScreenTransitionStageProps {
  children: React.ReactNode;
  stageStyle: {
    opacity: RNAnimated.Value;
    transform: Array<{translateY: RNAnimated.Value}>;
  };
  isTransitioning: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Animated screen foreground container that disables touches (`pointerEvents="none"`)
 * immediately during screen exit transitions and animates opacity + translateY at 60fps.
 */
export function ScreenTransitionStage({
  children,
  stageStyle,
  isTransitioning,
  style,
  testID,
}: ScreenTransitionStageProps) {
  return (
    <RNAnimated.View
      pointerEvents={isTransitioning ? 'none' : 'auto'}
      style={[stageStyles.fill, style, stageStyle]}
      testID={testID}>
      {children}
    </RNAnimated.View>
  );
}

const stageStyles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

export interface StepProgressBarProps {
  totalSteps: number;
  currentStep: number; // 0-indexed
  style?: StyleProp<ViewStyle>;
}

/**
 * Multi-step pill progress indicator syncing active pill width (10px -> 32px)
 * and accent color over 300ms cubic-bezier(0.22, 1, 0.36, 1).
 */
export function StepProgressBar({
  totalSteps,
  currentStep,
  style,
}: StepProgressBarProps) {
  return (
    <View style={[styles.row, style]} testID="step-progress-bar">
      {Array.from({length: totalSteps}, (_, index) => (
        <StepPill
          key={index}
          isActive={index === currentStep}
          isCompleted={index < currentStep}
        />
      ))}
    </View>
  );
}

function StepPill({
  isActive,
  isCompleted,
}: {
  isActive: boolean;
  isCompleted: boolean;
}) {
  const reduceMotion = useReducedMotion();
  const progress = useSharedValue(isActive ? 1 : 0);
  const completedProgress = useSharedValue(isCompleted ? 1 : 0);

  useEffect(() => {
    if (reduceMotion) {
      progress.value = isActive ? 1 : 0;
      completedProgress.value = isCompleted ? 1 : 0;
      return;
    }

    progress.value = withTiming(isActive ? 1 : 0, {
      duration: TRANSITION_MOTION.stepPillDurationMs,
      easing: SPLASH_EASE_OUT,
    });
    completedProgress.value = withTiming(isCompleted ? 1 : 0, {
      duration: TRANSITION_MOTION.stepPillDurationMs,
      easing: SPLASH_EASE_OUT,
    });
  }, [isActive, isCompleted, reduceMotion, progress, completedProgress]);

  const pillAnimatedStyle = useAnimatedStyle(() => {
    const width = 10 + progress.value * 22; // 10px idle -> 32px active pill
    const backgroundColor =
      progress.value > 0.05
        ? interpolateColor(
            progress.value,
            [0, 1],
            [COLORS.tonalNeutralPressed, COLORS.primaryAccent],
          )
        : interpolateColor(
            completedProgress.value,
            [0, 1],
            [COLORS.tonalNeutralPressed, COLORS.tonalBlueStrong],
          );

    return {
      width,
      backgroundColor,
    };
  });

  return (
    <Animated.View
      style={[styles.pill, pillAnimatedStyle]}
      testID={isActive ? 'step-pill-active' : 'step-pill-idle'}
    />
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pill: {
    height: 6,
    borderRadius: 999,
  },
});
