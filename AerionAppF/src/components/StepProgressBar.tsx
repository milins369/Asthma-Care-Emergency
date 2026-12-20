import React, {useEffect} from 'react';
import {StyleSheet, View, type StyleProp, type ViewStyle} from 'react-native';
import Animated, {
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  SPLASH_EASE_OUT,
  TRANSITION_MOTION,
  useReducedMotion,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';

export interface StepProgressBarProps {
  totalSteps: number;
  currentStep: number; // 0-indexed
  style?: StyleProp<ViewStyle>;
}

/**
 * Multi-step pill progress indicator morphing active pill width (10px -> 32px)
 * and accent color over 300ms cubic-bezier(0.22, 1, 0.36, 1).
 */
export function StepProgressBar({
  totalSteps,
  currentStep,
  style,
}: StepProgressBarProps) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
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
    const width = 10 + progress.value * 22;
    const backgroundColor =
      progress.value > 0.05
        ? interpolateColor(
            progress.value,
            [0, 1],
            [colors.tonalNeutralPressed, colors.primaryAccent],
          )
        : interpolateColor(
            completedProgress.value,
            [0, 1],
            [colors.tonalNeutralPressed, colors.tonalBlueStrong],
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

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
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
