import React, {useEffect, useId} from 'react';
import {StyleSheet, useWindowDimensions, View} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {Defs, RadialGradient, Rect, Stop} from 'react-native-svg';
import {useTheme} from '../theme/ThemeContext';
import {smoothFadeIn, useReducedMotion} from '../theme/theme';

// 48 seconds per slow clockwise 360-deg orbit on opposite corners
const ORBIT_DURATION_MS = 48000;

/**
 * Full-screen white background ambiance:
 * - Soft #FFECB5 warm glow starting from Bottom-Left corner
 * - Soft #A8CFF0 air-blue glow starting from Top-Right corner
 * - Both strictly light/airy pastels orbiting clockwise opposite one another very slowly
 * - Transform-only 60fps UI-thread animation, honoring Reduced Motion settings
 */
export function AmbientCanvasBackground() {
  const {colors, isDark} = useTheme();
  const {width, height} = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const blueGradientId = `canvas-blue-${safeId}`;
  const warmGradientId = `canvas-warm-${safeId}`;

  const orbitPhase = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      orbitPhase.value = 0;
      return;
    }

    orbitPhase.value = 0;
    orbitPhase.value = withRepeat(
      withTiming(Math.PI * 2, {
        duration: ORBIT_DURATION_MS,
        easing: Easing.linear,
      }),
      -1,
      false,
    );
  }, [reduceMotion, orbitPhase]);

  const orbSize = Math.round(Math.max(width, height) * 0.96);
  const baseLeft = width / 2 - orbSize / 2;
  const baseTop = height / 2 - orbSize / 2;
  const rx = width * 0.48;
  const ry = height * 0.46;

  // Starts Top-Right (-pi/4) and drifts clockwise
  const topRightBlueStyle = useAnimatedStyle(() => {
    const angle = -Math.PI / 4 + orbitPhase.value;
    return {
      transform: [
        {translateX: rx * Math.cos(angle)},
        {translateY: ry * Math.sin(angle)},
      ],
    };
  }, [rx, ry]);

  // Starts strictly opposite at Bottom-Left (+3*pi/4) and drifts clockwise
  const bottomLeftWarmStyle = useAnimatedStyle(() => {
    const angle = (3 * Math.PI) / 4 + orbitPhase.value;
    return {
      transform: [
        {translateX: rx * Math.cos(angle)},
        {translateY: ry * Math.sin(angle)},
      ],
    };
  }, [rx, ry]);

  return (
    <View
      pointerEvents="none"
      style={styles.container}
      testID="ambient-canvas-background">
      <Animated.View entering={smoothFadeIn} style={StyleSheet.absoluteFill}>
        <Animated.View
          style={[
            styles.orbFrame,
            {width: orbSize, height: orbSize, left: baseLeft, top: baseTop},
            bottomLeftWarmStyle,
          ]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={warmGradientId} cx="50%" cy="50%" r="50%">
                <Stop
                  offset="0%"
                  stopColor={colors.warmAlert}
                  stopOpacity={isDark ? '0.10' : '0.28'}
                />
                <Stop
                  offset="45%"
                  stopColor={colors.warmAlert}
                  stopOpacity={isDark ? '0.04' : '0.11'}
                />
                <Stop
                  offset="78%"
                  stopColor={colors.warmAlert}
                  stopOpacity={isDark ? '0.01' : '0.02'}
                />
                <Stop
                  offset="100%"
                  stopColor={colors.warmAlert}
                  stopOpacity="0"
                />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${warmGradientId})`} />
          </Svg>
        </Animated.View>

        <Animated.View
          style={[
            styles.orbFrame,
            {width: orbSize, height: orbSize, left: baseLeft, top: baseTop},
            topRightBlueStyle,
          ]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id={blueGradientId} cx="50%" cy="50%" r="50%">
                <Stop
                  offset="0%"
                  stopColor={colors.primaryAccent}
                  stopOpacity={isDark ? '0.12' : '0.22'}
                />
                <Stop
                  offset="45%"
                  stopColor={colors.primaryAccent}
                  stopOpacity={isDark ? '0.04' : '0.08'}
                />
                <Stop
                  offset="78%"
                  stopColor={colors.primaryAccent}
                  stopOpacity={isDark ? '0.01' : '0.02'}
                />
                <Stop
                  offset="100%"
                  stopColor={colors.primaryAccent}
                  stopOpacity="0"
                />
              </RadialGradient>
            </Defs>
            <Rect width="100%" height="100%" fill={`url(#${blueGradientId})`} />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  orbFrame: {
    position: 'absolute',
  },
});
