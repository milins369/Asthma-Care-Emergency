import React, {useEffect, useRef} from 'react';
import {
  StyleSheet,
  useWindowDimensions,
  View,
  type NativeScrollEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  COLORS,
  ENERGETIC_CURVE,
  MOTION,
  RADII,
  useReducedMotion,
} from '../theme/theme';

/**
 * Wraps form controls or cards to trigger a crisp, zero-layout-shift horizontal
 * shake whenever `triggerKey` becomes truthy/changes (e.g. validation error).
 */
export function ValidationShakeView({
  triggerKey,
  style,
  children,
}: {
  triggerKey?: string | number | boolean | null;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const offsetX = useSharedValue(0);
  const prevTriggerRef = useRef<string | number | boolean | null>(
    triggerKey ?? null,
  );

  useEffect(() => {
    const prev = prevTriggerRef.current;
    prevTriggerRef.current = triggerKey ?? null;

    if (!triggerKey || triggerKey === prev || reduceMotion) {
      offsetX.value = 0;
      return;
    }

    offsetX.value = withSequence(
      withTiming(-7, {duration: 48, easing: Easing.out(Easing.quad)}),
      withTiming(7, {duration: 56, easing: Easing.inOut(Easing.quad)}),
      withTiming(-5, {duration: 54, easing: Easing.inOut(Easing.quad)}),
      withTiming(4, {duration: 50, easing: Easing.inOut(Easing.quad)}),
      withTiming(0, {duration: 52, easing: Easing.out(Easing.quad)}),
    );
  }, [triggerKey, reduceMotion, offsetX]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{translateX: offsetX.value}],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

/**
 * Subtle ambient depth & breathing elevation for important hero logos, icons, and cards.
 * Uses transform-only GPU motion with full Reduced Motion compliance.
 */
export function HeroFloatDepth({
  amplitude = 3.5,
  scaleRange = 0.02,
  durationMs = 2800,
  style,
  children,
}: {
  amplitude?: number;
  scaleRange?: number;
  durationMs?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const floatPhase = useSharedValue(0);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(floatPhase);
      floatPhase.value = 0;
      return;
    }

    floatPhase.value = 0;
    floatPhase.value = withRepeat(
      withSequence(
        withTiming(1, {
          duration: durationMs / 2,
          easing: Easing.inOut(Easing.sin),
        }),
        withTiming(0, {
          duration: durationMs / 2,
          easing: Easing.inOut(Easing.sin),
        }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(floatPhase);
  }, [reduceMotion, durationMs, floatPhase]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      {translateY: -amplitude * floatPhase.value},
      {scale: 1 + scaleRange * floatPhase.value},
    ],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

/**
 * Smooth rotating wrapper for refresh / loading icons while `spinning` is active.
 */
export function SpinningIcon({
  spinning,
  style,
  children,
}: {
  spinning: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (!spinning || reduceMotion) {
      cancelAnimation(rotation);
      rotation.value = withTiming(0, {duration: 180});
      return;
    }
    rotation.value = 0;
    rotation.value = withRepeat(
      withTiming(360, {duration: 850, easing: Easing.linear}),
      -1,
      false,
    );
    return () => cancelAnimation(rotation);
  }, [spinning, reduceMotion, rotation]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{rotate: `${rotation.value}deg`}],
  }));

  return <Animated.View style={[style, spinStyle]}>{children}</Animated.View>;
}

/**
 * Crisp pulsing shimmer pill for loading / skeleton states without layout jump.
 */
export function ShimmerBar({
  width = '100%',
  height = 14,
  borderRadius = RADII.full,
  tintColor = COLORS.tonalBlue,
  delayMs = 0,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  tintColor?: string;
  delayMs?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0.55);

  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(pulse);
      pulse.value = 0.72;
      return;
    }
    pulse.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(1, {duration: 720, easing: Easing.inOut(Easing.sin)}),
          withTiming(0.42, {duration: 720, easing: Easing.inOut(Easing.sin)}),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(pulse);
  }, [reduceMotion, delayMs, pulse]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: pulse.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: tintColor,
        },
        style,
        animStyle,
      ]}
    />
  );
}

/**
 * Subtle pop-in badge for saved/copied/done success icons.
 */
export function PopBadge({
  activeKey,
  style,
  children,
}: {
  activeKey?: string | number | boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) {
      scale.value = 1;
      return;
    }
    scale.value = 0.76;
    scale.value = withSpring(1, MOTION.bouncyChipSpring);
  }, [activeKey, reduceMotion, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{scale: scale.value}],
  }));

  return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
}

/**
 * Helper tracker + viewport-aware reveal for scrollable sections below the fold.
 * Avoids hiding content on initial above-the-fold views or when Reduced Motion is active.
 */
export function useScrollViewportState() {
  const {height: windowHeight} = useWindowDimensions();
  const initialHeight = Math.max(windowHeight, 720);
  const [scrollBottom, setScrollBottom] = React.useState(initialHeight);
  const maxSeenRef = useRef(initialHeight);

  useEffect(() => {
    if (windowHeight > maxSeenRef.current) {
      maxSeenRef.current = windowHeight;
      setScrollBottom(windowHeight);
    }
  }, [windowHeight]);

  const handleScroll = React.useCallback(
    (e: {nativeEvent: NativeScrollEvent}) => {
      const nextBottom =
        e.nativeEvent.contentOffset.y +
        (e.nativeEvent.layoutMeasurement.height || initialHeight);
      if (nextBottom > maxSeenRef.current) {
        maxSeenRef.current = nextBottom;
        setScrollBottom(nextBottom);
      }
    },
    [initialHeight],
  );

  const handleContainerLayout = React.useCallback(
    (e: {nativeEvent: {layout: {height: number}}}) => {
      const h = e.nativeEvent.layout.height;
      if (h > maxSeenRef.current) {
        maxSeenRef.current = h;
        setScrollBottom(h);
      }
    },
    [],
  );

  return {scrollBottom, handleScroll, handleContainerLayout};
}

export function ScrollRevealView({
  scrollBottom,
  thresholdOffset = 40,
  delayMs = 0,
  style,
  children,
}: {
  scrollBottom: number;
  thresholdOffset?: number;
  delayMs?: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const [sectionTop, setSectionTop] = React.useState<number | null>(null);
  const revealedRef = useRef(false);

  const opacity = useSharedValue(reduceMotion ? 1 : 0);
  const translateY = useSharedValue(reduceMotion ? 0 : 14);

  const triggerReveal = React.useCallback(() => {
    if (revealedRef.current) {
      return;
    }
    revealedRef.current = true;
    opacity.value = withDelay(
      delayMs,
      withTiming(1, {duration: 320, easing: ENERGETIC_CURVE}),
    );
    translateY.value = withDelay(
      delayMs,
      withTiming(0, {duration: 340, easing: ENERGETIC_CURVE}),
    );
  }, [delayMs, opacity, translateY]);

  useEffect(() => {
    if (reduceMotion) {
      revealedRef.current = true;
      opacity.value = 1;
      translateY.value = 0;
      return;
    }

    if (
      !revealedRef.current &&
      sectionTop !== null &&
      sectionTop <= scrollBottom - thresholdOffset
    ) {
      triggerReveal();
    }
  }, [
    reduceMotion,
    sectionTop,
    scrollBottom,
    thresholdOffset,
    opacity,
    translateY,
    triggerReveal,
  ]);

  // Fail-safe so below-the-fold sections never stay hidden in non-layout environments (e.g. Jest)
  useEffect(() => {
    if (reduceMotion || sectionTop !== null || revealedRef.current) {
      return;
    }
    const fallbackTimer = setTimeout(triggerReveal, 420);
    return () => clearTimeout(fallbackTimer);
  }, [reduceMotion, sectionTop, triggerReveal]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{translateY: translateY.value}],
  }));

  return (
    <View
      onLayout={e => {
        if (sectionTop === null) {
          setSectionTop(e.nativeEvent.layout.y);
        }
      }}
      style={style}>
      <Animated.View style={animStyle}>{children}</Animated.View>
    </View>
  );
}

export const shimmerStyles = StyleSheet.create({
  cardSkeleton: {
    borderRadius: RADII.squircle,
    backgroundColor: COLORS.tonalNeutral,
    padding: 20,
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
});
