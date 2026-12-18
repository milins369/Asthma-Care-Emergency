import React, {useEffect, useRef, useState} from 'react';
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {COLORS, TRIGGER_BUTTON_MOTION} from '../theme/theme';
import {
  isAnyTransitionRunning,
  useSystemReduceMotion,
} from './TransitionCoordinator';

const RNAnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESS_EASE_OUT = Easing.out(Easing.ease);

export type PressTransitionRole = 'none' | 'screen' | 'popup';

export interface AnimatedPressableProps extends Omit<PressableProps, 'style'> {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /**
   * Animation scope:
   * - `'none'` (default): No press scale animation or transition lock
   *   (for checkboxes, switches, chips, copy/refresh actions, or non-navigation buttons).
   * - `'screen'` | `'popup'`: Applies the 1 -> 0.98 (90ms ease-out) / 1 (120ms)
   *   micro-animation and ignores rapid taps while a page or popup transition runs.
   */
  transitionRole?: PressTransitionRole;
  /** Deprecated hint kept only for caller compatibility when not using transitionRole */
  scaleTo?: number;
  hoverStyle?: StyleProp<ViewStyle>;
  focusRingColor?: string;
  preventDoubleTap?: boolean;
  doubleTapLockMs?: number;
}

/**
 * Pressable button that strictly applies press scale micro-animation (`1 -> 0.98`,
 * 90ms ease-out / 120ms release) and transition tap-locking ONLY when `transitionRole`
 * is `'screen'` or `'popup'`. Unrelated controls remain completely static on press.
 */
export function AnimatedPressable({
  children,
  style,
  hoverStyle,
  transitionRole = 'none',
  focusRingColor = COLORS.black,
  preventDoubleTap = false,
  doubleTapLockMs = 280,
  disabled,
  onPress,
  onPressIn,
  onPressOut,
  ...rest
}: AnimatedPressableProps) {
  const isTransitionTrigger = transitionRole !== 'none';
  const {reduceMotion, reduceMotionRef} = useSystemReduceMotion();

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [localLocked, setLocalLocked] = useState(false);

  const lockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressAnimRef = useRef<Animated.CompositeAnimation | null>(null);
  const scaleAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion || !isTransitionTrigger) {
      pressAnimRef.current?.stop();
      scaleAnim.setValue(1);
    }
  }, [reduceMotion, isTransitionTrigger, scaleAnim]);

  useEffect(() => {
    return () => {
      pressAnimRef.current?.stop();
      if (lockTimerRef.current) {
        clearTimeout(lockTimerRef.current);
      }
    };
  }, []);

  const isDisabled = Boolean(disabled || localLocked);

  const handlePressIn = (e: GestureResponderEvent) => {
    if (
      isTransitionTrigger &&
      !isDisabled &&
      !isAnyTransitionRunning() &&
      !reduceMotionRef.current
    ) {
      pressAnimRef.current?.stop();
      pressAnimRef.current = Animated.timing(scaleAnim, {
        toValue: TRIGGER_BUTTON_MOTION.pressScale,
        duration: TRIGGER_BUTTON_MOTION.pressInDurationMs,
        easing: PRESS_EASE_OUT,
        useNativeDriver: true,
      });
      pressAnimRef.current.start();
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    if (isTransitionTrigger) {
      pressAnimRef.current?.stop();
      if (reduceMotionRef.current) {
        scaleAnim.setValue(1);
      } else {
        pressAnimRef.current = Animated.timing(scaleAnim, {
          toValue: 1,
          duration: TRIGGER_BUTTON_MOTION.pressOutDurationMs,
          easing: PRESS_EASE_OUT,
          useNativeDriver: true,
        });
        pressAnimRef.current.start();
      }
    }
    onPressOut?.(e);
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (isDisabled) {
      return;
    }
    if (isTransitionTrigger && isAnyTransitionRunning()) {
      return;
    }
    if (preventDoubleTap) {
      setLocalLocked(true);
      if (lockTimerRef.current) {
        clearTimeout(lockTimerRef.current);
      }
      lockTimerRef.current = setTimeout(() => {
        setLocalLocked(false);
      }, doubleTapLockMs);
    }
    onPress?.(e);
  };

  const sharedStyles = [
    style,
    hovered && (hoverStyle ?? styles.defaultHover),
    focused && [
      styles.focusRing,
      {borderColor: focusRingColor},
      Platform.OS === 'web'
        ? ({
            outlineStyle: 'solid',
            outlineWidth: 2,
            outlineColor: focusRingColor,
            outlineOffset: 2,
          } as ViewStyle)
        : null,
    ],
  ];

  if (!isTransitionTrigger) {
    return (
      <Pressable
        {...rest}
        disabled={isDisabled}
        onPress={handlePress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onHoverIn={() => !isDisabled && setHovered(true)}
        onHoverOut={() => setHovered(false)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={sharedStyles}>
        {children}
      </Pressable>
    );
  }

  return (
    <RNAnimatedPressable
      {...rest}
      disabled={isDisabled}
      onPress={handlePress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onHoverIn={() => !isDisabled && setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        {transform: [{scale: scaleAnim}]},
        ...sharedStyles,
      ]}>
      {children}
    </RNAnimatedPressable>
  );
}

const styles = StyleSheet.create({
  defaultHover: {
    opacity: 0.95,
  },
  focusRing: {
    borderWidth: 2,
  },
});
