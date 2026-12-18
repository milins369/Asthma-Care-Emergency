import React, {useEffect} from 'react';
import {StyleSheet, type StyleProp, type ViewStyle} from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  SPLASH_EASE_OUT,
  TRANSITION_MOTION,
  isReducedMotionEnabled,
} from '../theme/theme';

export interface FadeUpEntryProps {
  children: React.ReactNode;
  skip?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Transitions the main screen in with transform+opacity fade-up (10px -> 0px, 380ms,
 * cubic-bezier(0.22, 1, 0.36, 1)). Under Reduced Motion accessibility settings,
 * swaps instantly with zero motion.
 */
export function FadeUpEntry({
  children,
  skip = false,
  style,
  testID,
}: FadeUpEntryProps) {
  const opacity = useSharedValue(skip ? 1 : 0);
  const translateY = useSharedValue(0);

  useEffect(() => {
    if (skip) {
      opacity.value = 1;
      translateY.value = 0;
      return;
    }

    let cancelled = false;

    const runEntry = async () => {
      const reduced = await isReducedMotionEnabled();
      if (cancelled) {
        return;
      }

      if (reduced) {
        translateY.value = 0;
        opacity.value = 1;
        return;
      }

      translateY.value = TRANSITION_MOTION.screenInTranslateY;
      opacity.value = withTiming(1, {
        duration: TRANSITION_MOTION.screenInDurationMs,
        easing: SPLASH_EASE_OUT,
        reduceMotion: ReduceMotion.System,
      });
      translateY.value = withTiming(0, {
        duration: TRANSITION_MOTION.screenInDurationMs,
        easing: SPLASH_EASE_OUT,
        reduceMotion: ReduceMotion.System,
      });
    };

    runEntry();

    return () => {
      cancelled = true;
    };
  }, [skip, opacity, translateY]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{translateY: translateY.value}],
  }));

  return (
    <Animated.View style={[styles.fill, style, animatedStyle]} testID={testID}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
